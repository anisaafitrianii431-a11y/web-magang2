import { useState, useEffect, useRef } from 'react';
import api from '../services/api';
import { CalendarDays, Eye, Paperclip, Pencil, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../config/api';
import PengaturanKompresi from '../pages/admin/PengaturanKompresi';

export default function DaftarPemagang() {
  const tanggalSelesaiRef = useRef(null);
  const [dataPendaftaran, setDataPendaftaran] = useState([]);
  const [listPeriode, setListPeriode] = useState([]);
  const [listPembimbing, setListPembimbing] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(null); // item yg akan dihapus
  const [deleting, setDeleting] = useState(false);
  const [savingChanges, setSavingChanges] = useState(false);
  const [previewingLetter, setPreviewingLetter] = useState(false);
  const [acceptanceNotice, setAcceptanceNotice] = useState(null);

  const fetchData = async () => {
    try {
      const [pendaftaranRes, periodeRes, pembimbingRes] = await Promise.all([
        api.get('/pendaftaran'),
        api.get('/periode'),
        // The pendaftaran approval API expects a pembimbing user ID, so use
        // the admin endpoint that returns users with role "pembimbing".
        api.get('/admin/pembimbing')
      ]);
      const pendaftaran = pendaftaranRes.data?.data;
      const periode = periodeRes.data?.data;
      const pembimbing = pembimbingRes.data?.data ?? pembimbingRes.data;

      const sortedPendaftaran = Array.isArray(pendaftaran)
        ? [...pendaftaran].sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
        : [];
      setDataPendaftaran(sortedPendaftaran);
      setListPeriode(Array.isArray(periode) ? periode : []);
      setListPembimbing(Array.isArray(pembimbing) ? pembimbing : []);
    } catch (error) {
      console.error('Failed to fetch data', error);
    }
  };

  useEffect(() => {
    const timeoutId = setTimeout(fetchData, 0);
    return () => clearTimeout(timeoutId);
  }, []);

  const [formData, setFormData] = useState({
    nama_user: '',
    nim_user: '',
    program_studi_user: '',
    alamat_user: '',
    email_user: '',
    no_hp_user: '',
    periode_id: '1',
    pembimbing_id: '',
    asal_instansi: '',
    file_surat_pengantar: null,
    status: 'Pemagang Aktif',
    tanggal_daftar: new Date().toISOString().split('T')[0],
    tanggal_selesai: '',
    file_surat_balasan: null
  });

  const [editingId, setEditingId] = useState(null);

  const handlePreviewReplyLetter = async () => {
    const file = formData.file_surat_balasan;
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      alert('Pratinjau diblokir browser. Izinkan pop-up untuk melihat PDF.');
      return;
    }

    setPreviewingLetter(true);
    try {
      const pdfBlob = file instanceof File
        ? file
        : (await api.get(`/pendaftaran/${editingId}/surat-balasan/preview`, { responseType: 'blob' })).data;
      const url = URL.createObjectURL(new Blob([pdfBlob], { type: 'application/pdf' }));
      previewWindow.opener = null;
      previewWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      previewWindow.close();
      let message = error.response?.data?.message;
      if (!message && error.response?.data instanceof Blob) {
        try {
          const responseBody = JSON.parse(await error.response.data.text());
          message = responseBody.message;
        } catch {
          // Keep the generic message when the server response is not JSON.
        }
      }
      alert(message || 'Pratinjau surat gagal dibuka. Silakan coba lagi.');
    } finally {
      setPreviewingLetter(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (editingId === null) return;
    setSavingChanges(true);

    const payload = new FormData();
    payload.append('status', formData.status);
    if (formData.pembimbing_id) {
      payload.append('pembimbing_id', formData.pembimbing_id);
    }
    if (formData.tanggal_selesai) {
      payload.append('tanggal_selesai', formData.tanggal_selesai);
    }
    if (formData.file_surat_balasan instanceof File) {
      payload.append('file_surat_balasan', formData.file_surat_balasan);
    }

    try {
      const { data: result } = await api.post(`/pendaftaran/${editingId}/status`, payload, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      if (formData.status === 'Pemagang Aktif') {
        const emailStatus = result.email_notification?.sent
          ? 'Email penerimaan terkirim.'
          : result.email_notification?.already_sent
            ? 'Email penerimaan sudah terkirim sebelumnya.'
            : result.email_notification?.message || 'Email penerimaan belum terkirim.';
        setAcceptanceNotice({
          emailStatus,
          whatsappStatus: result.whatsapp_notification?.message || 'Notifikasi WhatsApp belum disiapkan.',
          whatsappUrl: result.whatsapp_notification?.url || '',
          portalStatus: result.data?.file_surat_balasan
            ? 'Surat PDF tersedia untuk diunduh di halaman peserta.'
            : 'Surat penerimaan sedang disiapkan untuk halaman peserta.',
        });
      } else {
        setAcceptanceNotice(null);
        alert('Status pendaftaran berhasil diupdate.');
      }
      setEditingId(null);
      fetchData(); // Refresh
    } catch (error) {
      console.log(error.response?.data);
      alert(`Gagal mengupdate status pendaftaran: ${error.response?.data?.message || JSON.stringify(error.response?.data?.errors)}`);
    } finally {
      setSavingChanges(false);
    }
  };

  const handleReplyLetterFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      alert('Berkas surat penerimaan harus berformat PDF.');
      event.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Ukuran PDF maksimal 10 MB.');
      event.target.value = '';
      return;
    }
    setFormData((current) => ({ ...current, file_surat_balasan: file }));
  };

  const handleEdit = (item) => {
    setAcceptanceNotice(null);
    setEditingId(item.id);
    setFormData({
      nama_user: item.user?.nama || item.user?.name || '',
      nim_user: item.user?.nim || '',
      program_studi_user: item.user?.program_studi || '',
      alamat_user: item.user?.alamat || '',
      email_user: item.user?.email,
      no_hp_user: item.user?.no_hp || item.no_hp_user || '',
      foto_user: item.user?.foto || '',
      periode_id: item.periode_id ? item.periode_id.toString() : '1',
      pembimbing_id: item.pembimbing_id ? item.pembimbing_id.toString() : '',
      asal_instansi: item.asal_instansi,
      file_surat_pengantar: item.file_surat_pengantar, // Tetap set supaya tampil namanya
      status: item.status === 'Ditolak' ? 'Ditolak' : 'Pemagang Aktif',
      tanggal_daftar: item.tanggal_daftar,
      tanggal_selesai: item.tanggal_selesai ? String(item.tanggal_selesai).slice(0, 10) : '',
      file_surat_balasan: item.file_surat_balasan || null
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (item) => {
    setConfirmDelete(item);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/pendaftaran/${confirmDelete.id}`);
      setConfirmDelete(null);
      fetchData();
    } catch (error) {
      alert(`Gagal menghapus data: ${error.response?.data?.message || 'Terjadi kesalahan, silakan coba lagi.'}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
    <div style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}>
      {editingId === null && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#0f172a', fontSize: '20px' }}>Data Pendaftaran & Pemagang</h2>
          <p style={{ margin: '5px 0 0', color: '#64748b', fontSize: '14px' }}>Kelola informasi peserta, instansi mitra, serta status pemagang.</p>
        </div>
      </div>}

      {editingId === null && <div style={{ marginBottom: '22px' }}>
        <PengaturanKompresi />
      </div>}

      {/* Form Pengelolaan Data (Hanya Muncul Saat Edit) */}
      {editingId !== null && (
        <div style={{ background: '#f8fafc', padding: '20px', borderRadius: '12px', marginBottom: '30px', border: '2px solid #3b82f6', boxShadow: '0 4px 6px -1px rgba(59, 130, 246, 0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '15px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#1e40af', display: 'flex', alignItems: 'center', gap: '8px' }}>✏️ Ubah Status / Data Pendaftaran</h3>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              style={{ background: 'white', color: '#475569', border: '1px solid #cbd5e1', padding: '8px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '13px', flexShrink: 0 }}
            >
              ← Kembali ke daftar
            </button>
          </div>
          <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            {/* Kiri: Data Pemagang (Read-Only) */}
            <div style={{ background: '#f1f5f9', padding: '15px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h4 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#334155', borderBottom: '1px solid #cbd5e1', paddingBottom: '8px' }}>Data Pendaftar (Otomatis)</h4>
              <div>
                <span style={{ display: 'block', fontSize: '11px', color: '#64748b', fontWeight: 'bold' }}>NAMA PEMAGANG</span>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', gap: '10px', marginTop: '4px' }}>
                  <div style={{ minWidth: 0, flex: '0 1 260px' }}>
                    <div style={{ fontSize: '14px', color: '#0f172a', fontWeight: '500' }}>{formData.nama_user}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>NIM: {formData.nim_user || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Email: {formData.email_user || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>No. HP: {formData.no_hp_user || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Program Studi: {formData.program_studi_user || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Alamat: {formData.alamat_user || '-'}</div>
                  </div>
                  {formData.foto_user && (
                    <img
                      src={`${API_BASE_URL.replace(/\/api\/?$/, '')}/storage/${formData.foto_user.replace(/^\/+/, '').replace(/^storage\//, '')}`}
                      alt={`Pas foto ${formData.nama_user}`}
                      style={{ width: '90px', height: '120px', objectFit: 'cover', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', flexShrink: 0 }}
                      onError={(event) => { event.currentTarget.style.display = 'none'; }}
                    />
                  )}
                </div>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', color: '#64748b', fontWeight: 'bold' }}>ASAL INSTANSI</span>
                <div style={{ fontSize: '14px', color: '#0f172a' }}>{formData.asal_instansi}</div>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', color: '#64748b', fontWeight: 'bold' }}>GELOMBANG MAGANG</span>
                <div style={{ fontSize: '14px', color: '#0f172a' }}>
                  {(() => {
                    const p = listPeriode.find(p => p.id.toString() === formData.periode_id);
                    return p ? `${new Date(p.tanggal_mulai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()} - ${new Date(p.tanggal_selesai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()}` : '-';
                  })()}
                </div>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '11px', color: '#64748b', fontWeight: 'bold' }}>SURAT PENGANTAR (DARI KAMPUS/SEKOLAH)</span>
                <div style={{ fontSize: '13px', color: '#3b82f6', fontWeight: '500', cursor: 'pointer' }}>📄 {formData.file_surat_pengantar ? (typeof formData.file_surat_pengantar === 'string' ? formData.file_surat_pengantar : formData.file_surat_pengantar.name) : 'Tidak ada berkas'}</div>
              </div>
            </div>

            {/* Kanan: Aksi Admin (Editable) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <h4 style={{ margin: '0', fontSize: '14px', color: '#334155', borderBottom: '1px solid #cbd5e1', paddingBottom: '8px' }}>Tindakan Admin</h4>

              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>Surat Penerimaan (.pdf) <span style={{ color: '#64748b' }}>(opsional)</span></label>
                <p style={{ margin: '0 0 8px 0', fontSize: '11px', color: '#64748b' }}>Jika PDF dilampirkan, surat ini dikirim sebagai lampiran email dan tersedia untuk diunduh peserta. Jika tidak, surat dibuat otomatis saat peserta diterima.</p>
                <div style={{ position: 'relative', width: '100%', padding: '15px', border: '1px dashed #cbd5e1', borderRadius: '6px', textAlign: 'center', background: 'white', cursor: 'pointer' }}>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={handleReplyLetterFileChange}
                    style={{ opacity: 0, position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                  />
                  <div style={{ fontSize: '13px', color: '#475569', fontWeight: '500' }}>
                    {formData.file_surat_balasan
                      ? (typeof formData.file_surat_balasan === 'string' ? formData.file_surat_balasan.split('/').pop() : formData.file_surat_balasan.name)
                      : 'Klik untuk memilih PDF surat penerimaan'}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                  <button
                    type="button"
                    onClick={handlePreviewReplyLetter}
                    disabled={previewingLetter}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px', padding: '9px 13px', border: '1px solid #cbd5e1', borderRadius: '7px', background: '#fff', color: '#334155', cursor: previewingLetter ? 'wait' : 'pointer', opacity: previewingLetter ? 0.65 : 1, fontWeight: '600' }}
                  >
                    <Eye size={16} /> {previewingLetter ? 'Menyiapkan...' : 'Pratinjau PDF'}
                  </button>
                  <button
                    type="submit"
                    disabled={formData.status !== 'Pemagang Aktif' || savingChanges}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px', padding: '9px 13px', border: 'none', borderRadius: '7px', background: '#4f46e5', color: '#fff', cursor: formData.status === 'Pemagang Aktif' && !savingChanges ? 'pointer' : 'not-allowed', opacity: formData.status === 'Pemagang Aktif' && !savingChanges ? 1 : 0.55, fontWeight: '700' }}
                  >
                    <Paperclip size={16} /> {savingChanges ? 'Mengirim...' : 'Lampirkan & Kirim'}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>Pilih Status Pendaftaran</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'Pemagang Aktif' })}
                    style={{
                      padding: '11px 16px',
                      borderRadius: '8px',
                      border: formData.status === 'Pemagang Aktif' ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      background: formData.status === 'Pemagang Aktif' ? '#dcfce7' : '#ffffff',
                      color: formData.status === 'Pemagang Aktif' ? '#15803d' : '#475569',
                      fontWeight: '700',
                      fontSize: '14px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: formData.status === 'Pemagang Aktif' ? '0 2px 4px rgba(22, 163, 74, 0.15)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontSize: '15px' }}>✓</span> Terima
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'Ditolak' })}
                    style={{
                      padding: '11px 16px',
                      borderRadius: '8px',
                      border: formData.status === 'Ditolak' ? '2px solid #dc2626' : '1px solid #cbd5e1',
                      background: formData.status === 'Ditolak' ? '#fee2e2' : '#ffffff',
                      color: formData.status === 'Ditolak' ? '#b91c1c' : '#475569',
                      fontWeight: '700',
                      fontSize: '14px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: formData.status === 'Ditolak' ? '0 2px 4px rgba(220, 38, 38, 0.15)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontSize: '15px' }}>✕</span> Tolak
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>Tugaskan Pembimbing Lapangan</label>
                <select
                  value={formData.pembimbing_id}
                  onChange={(e) => setFormData({ ...formData, pembimbing_id: e.target.value })}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', outline: 'none', fontSize: '14px', boxSizing: 'border-box', background: '#ffffff', color: '#0f172a', cursor: 'pointer' }}
                >
                  <option value="">-- Belum Ditentukan --</option>
                  {listPembimbing.map(p => (
                    <option key={p.id} value={p.id}>{p.nama || p.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>Set Tanggal Selesai Magang</label>
                <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                  <input
                    ref={tanggalSelesaiRef}
                    type="date"
                    value={formData.tanggal_selesai}
                    onChange={(e) => setFormData({ ...formData, tanggal_selesai: e.target.value })}
                    style={{ width: '100%', padding: '10px 44px 10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', outline: 'none', fontSize: '14px', boxSizing: 'border-box', color: '#0f172a', background: 'white' }}
                  />
                  <button
                    type="button"
                    aria-label="Pilih tanggal selesai magang dari kalender"
                    title="Pilih tanggal dari kalender"
                    onClick={() => {
                      const input = tanggalSelesaiRef.current;
                      if (!input) return;
                      if (typeof input.showPicker === 'function') input.showPicker();
                      else input.focus();
                    }}
                    style={{ position: 'absolute', right: '6px', display: 'grid', placeItems: 'center', width: '32px', height: '32px', border: 0, borderRadius: '5px', color: '#4f46e5', background: '#eef2ff', cursor: 'pointer' }}
                  >
                    <CalendarDays size={18} />
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', gridColumn: '1 / -1', marginTop: '5px' }}>
              <button type="submit" disabled={savingChanges} style={{ background: '#4f46e5', color: 'white', padding: '10px 20px', border: 'none', borderRadius: '6px', cursor: savingChanges ? 'wait' : 'pointer', fontWeight: '600', fontSize: '14px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', opacity: savingChanges ? 0.7 : 1 }}>
                {savingChanges ? 'Menyimpan...' : editingId !== null ? 'Simpan Perubahan' : 'Tambah Data'}
              </button>
              {editingId !== null && (
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  style={{ background: 'white', color: '#475569', border: '1px solid #cbd5e1', padding: '10px 20px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '14px' }}
                >
                  Batal
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {editingId === null && acceptanceNotice && (
        <div role="status" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '16px 18px', borderRadius: '10px', marginBottom: '20px' }}>
          <strong>Status diterima dan surat penerimaan tersedia.</strong>
          <div style={{ marginTop: '6px', fontSize: '13px' }}>{acceptanceNotice.emailStatus}</div>
          <div style={{ marginTop: '6px', fontSize: '13px' }}>{acceptanceNotice.whatsappStatus}</div>
          {acceptanceNotice.whatsappUrl && (
            <a
              href={acceptanceNotice.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'inline-flex', marginTop: '10px', padding: '8px 12px', borderRadius: '7px', background: '#16a34a', color: '#fff', fontSize: '13px', fontWeight: 700, textDecoration: 'none' }}
            >
              Buka WhatsApp untuk mengirim notifikasi
            </a>
          )}
          <div style={{ marginTop: '6px', fontSize: '13px' }}>{acceptanceNotice.portalStatus}</div>
        </div>
      )}

      {/* Tabel Rekapitulasi Data Pendaftaran */}
      {editingId === null && <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ padding: '15px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '16px' }}>👥</span>
          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: '600', color: '#0f172a' }}>Daftar Pendaftaran / Pemagang ({dataPendaftaran.length} Data)</h3>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '800px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '15px 20px', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>User / Instansi</th>
                <th style={{ padding: '15px 20px', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>Periode & Pembimbing</th>
                <th style={{ padding: '15px 20px', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>Berkas</th>
                <th style={{ padding: '15px 20px', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>Status</th>
                <th style={{ padding: '15px 20px', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {dataPendaftaran.map((item, index) => (
                <tr key={item.id} style={{ borderBottom: index === dataPendaftaran.length - 1 ? 'none' : '1px solid #e2e8f0', transition: 'background 0.2s', ':hover': { background: '#f8fafc' } }}>
                  <td style={{ padding: '15px 20px' }}>
                    <div style={{ fontSize: '14px', fontWeight: '600', color: '#0f172a' }}>{item.user?.nama || item.user?.name || 'Peserta Magang'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>NIM: {item.user?.nim || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>{item.user?.email || '-'} | {item.user?.no_hp || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Program Studi: {item.user?.program_studi || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Alamat: {item.user?.alamat || '-'}</div>
                    <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px' }}>{item.asal_instansi}</div>
                  </td>
                  <td style={{ padding: '15px 20px' }}>
                    <div style={{ fontSize: '13px', color: '#334155', background: '#e2e8f0', display: 'inline-block', padding: '2px 8px', borderRadius: '4px', marginBottom: '4px' }}>
                      {item.periode ? `${new Date(item.periode.tanggal_mulai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()} - ${new Date(item.periode.tanggal_selesai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()}` : '-'}
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>👨‍🏫 {item.pembimbing?.nama || item.pembimbing?.name || '-'}</div>
                  </td>
                  <td style={{ padding: '15px 20px' }}>
                    <div style={{ fontSize: '12px', color: '#3b82f6', marginBottom: '2px' }}>📄 {item.file_surat_pengantar || '-'}</div>
                    <div style={{ fontSize: '12px', color: '#10b981' }}>✉️ {item.file_surat_balasan || '-'}</div>
                  </td>
                  <td style={{ padding: '15px 20px' }}>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: '600',
                      background: item.status === 'Pemagang Aktif' ? '#dcfce7' : item.status === 'Ditolak' ? '#fee2e2' : item.status === 'Alumni' ? '#e0e7ff' : '#fef3c7',
                      color: item.status === 'Pemagang Aktif' ? '#166534' : item.status === 'Ditolak' ? '#991b1b' : item.status === 'Alumni' ? '#3730a3' : '#92400e'
                    }}>
                      {item.status}
                    </span>
                  </td>
                  <td style={{ padding: '15px 20px', textAlign: 'right', whiteSpace: 'nowrap', minWidth: '150px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '7px 11px', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' }}
                    >
                      <Pencil size={14} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', background: '#fff1f2', color: '#be123c', border: '1px solid #fecdd3', padding: '7px 11px', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' }}
                    >
                      <Trash2 size={14} />
                      Hapus
                    </button>
                    </div>
                  </td>
                </tr>
              ))}
              {dataPendaftaran.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '14px' }}>
                    Belum ada pengajuan magang. Peserta membuat akun sendiri, melengkapi formulir, lalu data pengajuannya akan muncul di sini untuk diverifikasi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>}
    </div>

      {/* Modal Konfirmasi Hapus */}
      {confirmDelete && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(15,23,42,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backdropFilter: 'blur(3px)',
          padding: '20px',
        }}>
          <div style={{
            background: '#fff',
            borderRadius: '16px',
            padding: '32px 28px',
            maxWidth: '420px',
            width: '100%',
            boxShadow: '0 20px 60px rgba(15,23,42,0.18)',
            textAlign: 'center',
          }}>
            {/* Ikon peringatan */}
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%',
              background: '#fee2e2', display: 'flex', alignItems: 'center',
              justifyContent: 'center', margin: '0 auto 18px', fontSize: '26px',
            }}>
              🗑️
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
              Hapus Pendaftaran?
            </h3>
            <p style={{ margin: '0 0 6px', fontSize: '14px', color: '#475569', lineHeight: '1.5' }}>
              Anda akan menghapus data pendaftaran milik:
            </p>
            <p style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: '700', color: '#1e293b' }}>
              {confirmDelete.user?.nama || confirmDelete.user?.name || 'Peserta Magang'}
            </p>
            <p style={{ margin: '0 0 20px', fontSize: '12px', color: '#94a3b8' }}>
              NIM: {confirmDelete.user?.nim || '-'} &nbsp;•&nbsp; {confirmDelete.asal_instansi || '-'}
            </p>
            <div style={{
              background: '#fff7ed', border: '1px solid #fed7aa',
              borderRadius: '8px', padding: '10px 14px', marginBottom: '24px',
              textAlign: 'left',
            }}>
              <p style={{ margin: 0, fontSize: '12px', color: '#c2410c', fontWeight: '600' }}>
                Tindakan ini tidak dapat dibatalkan. Berkas pendaftaran akan ikut dihapus, tetapi akun peserta tetap tersimpan.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
                style={{
                  flex: 1, padding: '10px 20px',
                  background: '#f8fafc', color: '#475569',
                  border: '1px solid #e2e8f0', borderRadius: '8px',
                  fontWeight: '600', fontSize: '14px', cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                style={{
                  flex: 1, padding: '10px 20px',
                  background: deleting ? '#fca5a5' : '#ef4444',
                  color: '#fff',
                  border: 'none', borderRadius: '8px',
                  fontWeight: '700', fontSize: '14px',
                  cursor: deleting ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                  transition: 'background .15s',
                }}
              >
                {deleting ? 'Menghapus…' : '🗑️ Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
