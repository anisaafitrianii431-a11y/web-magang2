import { useEffect, useRef, useState } from 'react';
import { X, Download, FileText, AlertCircle, Calendar, User } from 'lucide-react';
import api from '../services/api';
import StatusBadge from './StatusBadge';

function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function extractApiError(error, fallbackMessage) {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      if (parsed?.message) return parsed.message;
    } catch {
      // Ignore non-JSON blob error body and fall back below.
    }
  }
  return data?.message || error?.message || fallbackMessage;
}

export default function DetailModal({ isOpen, onClose, laporan, canModerate = false, showStatus = true, onSubmitStatus, onOpenFinalize, onOpenAssessment, isSavingStatus = false, statusError = '' }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const previewRef = useRef(null);
  const modalContentRef = useRef(null);
  const [downloadError, setDownloadError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [selectedStatus, setSelectedStatus] = useState(laporan?.status_laporan || 'Menunggu Review');
  const [catatanRevisi, setCatatanRevisi] = useState(laporan?.catatan_revisi || '');
  const [reviewValidationError, setReviewValidationError] = useState('');
  const googleDocLink = laporan?.riwayat_revisi?.find((revision) => revision.link_google_doc)?.link_google_doc
    || laporan?.link_google_doc;
  const isRevisi = String(laporan?.status_laporan || '').trim().toLowerCase() === 'revisi';
  const canSign = canModerate && Boolean(onOpenFinalize);
  const canAssess = canModerate && !isRevisi && Boolean(onOpenAssessment);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSelectedStatus(laporan?.status_laporan || 'Menunggu Review');
      setCatatanRevisi(laporan?.catatan_revisi || '');
      setReviewValidationError('');
      setDownloadError('');
      setStatusNotice('');
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [laporan?.id_laporan, laporan?.status_laporan, laporan?.catatan_revisi]);

  useEffect(() => {
    if (previewUrl && previewRef.current) {
      previewRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen || !laporan) return null;

  const downloadPdf = async (urls, filename, fallbackMessage) => {
    setIsDownloading(true);
    setDownloadError('');

    try {
      let response;
      let lastError;
      for (const url of urls) {
        try {
          response = await api.get(url, { responseType: 'blob' });
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!response) throw lastError || new Error(fallbackMessage);

      const fileUrl = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = fileUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 30000);
    } catch (error) {
      setDownloadError(await extractApiError(error, fallbackMessage));
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadSource = () => {
    const urls = [];
    if (laporan.file_laporan_pdf) {
      urls.push(`/v1/laporan-magang/${laporan.id_laporan}/download?source=1`);
    }
    if (laporan.link_google_doc || laporan.riwayat_revisi?.some((revision) => revision.link_google_doc)) {
      urls.push(`/v1/laporan-magang/${laporan.id_laporan}/google-doc-pdf`);
    }
    if (urls.length === 0) {
      setDownloadError('Berkas laporan belum tersedia untuk diunduh.');
      return undefined;
    }
    const filename = laporan.file_laporan_pdf?.split('/').pop() || `laporan-${laporan.id_laporan}.pdf`;
    return downloadPdf(urls, filename, 'Dokumen laporan gagal diunduh.');
  };

  const handleDownloadFinal = () => downloadPdf(
    [`/v1/laporan-magang/${laporan.id_laporan}/download`],
    laporan.file_pdf_final?.split('/').pop() || `laporan-final-${laporan.id_laporan}.pdf`,
    'PDF final gagal diunduh.'
  );

  const scrollToTop = () => {
    modalContentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePreviewFinal = async () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      scrollToTop();
      return;
    }

    setIsPreviewing(true);
    setDownloadError('');

    try {
      const response = await api.get(`/v1/laporan-magang/${laporan.id_laporan}/download`, {
        responseType: 'blob',
      });
      setPreviewUrl(URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' })));
    } catch (error) {
      setDownloadError(await extractApiError(error, 'PDF final gagal dimuat.'));
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!selectedStatus || !onSubmitStatus) return;
    if (selectedStatus === 'Revisi' && !catatanRevisi.trim()) {
      setReviewValidationError('Isi catatan agar peserta tahu bagian yang perlu diperbaiki.');
      return;
    }
    setReviewValidationError('');
    setStatusNotice('');
    const saved = await onSubmitStatus(laporan.id_laporan, selectedStatus, catatanRevisi);
    if (saved) {
      setStatusNotice('Status laporan berhasil disimpan.');
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '20px'
      }}
    >
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          width: '100%',
          maxWidth: previewUrl ? '820px' : '640px',
          maxHeight: '90vh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
          border: '1px solid #e2e8f0',
          animation: 'fadeInModal 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#ffffff',
            flexShrink: 0
          }}
        >
          <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0f172a' }}>
            Detail Laporan Magang
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '6px', borderRadius: '8px', display: 'flex', alignItems: 'center' }}
            title="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div
          ref={modalContentRef}
          className="detail-modal-scroll"
          style={{ padding: '24px', flex: 1, minHeight: 0, overflowY: 'scroll' }}
        >
          {/* Header Info */}
          <div style={{ marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '9999px', background: '#eef2ff', color: '#4f46e5' }}>
                {laporan.kategori_laporan || 'Individu'}
              </span>
              {showStatus && <StatusBadge status={laporan.status_laporan} />}
            </div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: '0 0 6px', lineHeight: 1.35 }}>
              {laporan.judul_laporan}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#64748b' }}>
              <User size={13} color="#94a3b8" />
              <span>{laporan.nama_peserta || 'Peserta Magang'}</span>
              <span>•</span>
              <Calendar size={13} color="#94a3b8" />
              <span>Submit: {formatDateTime(laporan.tgl_submit)}</span>
            </div>
          </div>

          {/* Dokumen & Google Docs Box */}
          <div style={{ background: '#f8fafc', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '16px', marginBottom: '18px' }}>
            <span style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#475569', letterSpacing: '0.5px', marginBottom: '10px' }}>
              DOKUMEN & TAUTAN LAPORAN:
            </span>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px 16px', backgroundColor: '#eff6ff', borderRadius: '10px', border: '1.5px solid #bfdbfe' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                <FileText size={16} color="#2563eb" style={{ flexShrink: 0 }} />
                {googleDocLink ? (
                  <a
                    href={googleDocLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={googleDocLink}
                    style={{ fontSize: '13px', fontWeight: 650, color: '#1e40af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    Buka dokumen Google Docs/Drive
                  </a>
                ) : (
                  <span
                    title={laporan.file_laporan_pdf || 'Dokumen Laporan'}
                    style={{ fontSize: '13px', fontWeight: 650, color: '#1e40af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {laporan.file_laporan_pdf?.split('/').pop() || 'Dokumen Laporan'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleDownloadSource}
                disabled={isDownloading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0, whiteSpace: 'nowrap', backgroundColor: '#2563eb', color: '#ffffff', border: 'none', padding: '6px 12px', borderRadius: '8px', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
              >
                <Download size={13} />
                <span>{isDownloading ? 'Mengunduh...' : 'Unduh'}</span>
              </button>
            </div>
            {downloadError && <p role="alert" style={{ color: '#b91c1c', fontSize: '12px', marginBottom: 0 }}>{downloadError}</p>}
            {!laporan.file_laporan_pdf && googleDocLink && (
              <p style={{ color: '#64748b', fontSize: '11.5px', margin: '8px 0 0', lineHeight: 1.45 }}>
                Jika tombol Unduh gagal karena dokumen Google Docs privat, klik <strong>Buka dokumen Google Docs/Drive</strong> atau langsung tekan <strong>Tanda Tangan &amp; Stempel</strong> untuk memilih file PDF dari perangkat.
              </p>
            )}
          </div>

          {/* PDF final section is always shown so every report detail has the same layout. */}
          <div style={{ background: '#f0fdf4', borderRadius: '14px', border: '1px solid #bbf7d0', padding: '16px', marginBottom: '18px' }}>
              <span style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#166534', letterSpacing: '0.5px', marginBottom: '8px' }}>
                PDF FINAL BERTANDA TANGAN & STEMPEL:
              </span>
              {laporan.file_pdf_final ? <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handlePreviewFinal}
                  disabled={isPreviewing}
                  style={{ padding: '7px 14px', borderRadius: '8px', background: '#ffffff', border: '1.5px solid #86efac', color: '#15803d', fontSize: '12px', fontWeight: 650, cursor: 'pointer' }}
                >
                  {isPreviewing ? 'Memuat...' : previewUrl ? 'Tutup Pratinjau' : 'Pratinjau PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFinal}
                  disabled={isDownloading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 14px', borderRadius: '8px', background: '#16a34a', border: 'none', color: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                >
                  <Download size={13} />
                  <span>{isDownloading ? 'Mengunduh...' : 'Unduh PDF Final'}</span>
                </button>
                {canSign && (
                  <button
                    type="button"
                    onClick={() => onOpenFinalize(laporan)}
                    style={{ padding: '7px 14px', borderRadius: '8px', background: '#16a34a', border: 'none', color: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Perbarui Tanda Tangan
                  </button>
                )}
                {canAssess && (
                  <button
                    type="button"
                    onClick={() => onOpenAssessment(laporan)}
                    style={{ padding: '7px 14px', borderRadius: '8px', background: '#4f46e5', border: 'none', color: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Beri Nilai
                  </button>
                )}
              </div>
              : <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <p style={{ margin: 0, color: '#166534', fontSize: '12px' }}>PDF final belum tersedia.</p>
                {canSign && (
                  <button
                    type="button"
                    onClick={() => onOpenFinalize(laporan)}
                    style={{ padding: '7px 14px', borderRadius: '8px', background: '#16a34a', border: 'none', color: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Tanda Tangan &amp; Stempel
                  </button>
                )}
                {canAssess && (
                  <button
                    type="button"
                    onClick={() => onOpenAssessment(laporan)}
                    style={{ padding: '7px 14px', borderRadius: '8px', background: '#4f46e5', border: 'none', color: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Beri Nilai
                  </button>
                )}
              </div>}
              {previewUrl && (
                <>
                  <iframe
                    ref={previewRef}
                    title="Pratinjau PDF final laporan"
                    src={`${previewUrl}#view=FitH`}
                    style={{
                      width: '100%',
                      height: 'clamp(360px, 55vh, 520px)',
                      border: '1px solid #cbd5e1',
                      borderRadius: '10px',
                      marginTop: '12px',
                      display: 'block',
                    }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button
                      type="button"
                      onClick={handlePreviewFinal}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        background: '#ffffff',
                        border: '1.5px solid #86efac',
                        color: '#15803d',
                        fontSize: '12px',
                        fontWeight: 650,
                        cursor: 'pointer',
                      }}
                    >
                      Tutup Pratinjau
                    </button>
                  </div>
                </>
              )}
            </div>

          {/* Catatan Revisi dari Pembimbing */}
          {laporan.catatan_revisi && (
            <div style={{ background: '#fff1f2', borderRadius: '14px', border: '1px solid #fecdd3', padding: '16px', marginBottom: '18px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 800, color: '#991b1b', letterSpacing: '0.5px', marginBottom: '6px' }}>
                <AlertCircle size={14} color="#e11d48" />
                <span>CATATAN REVIEW PEMBIMBING:</span>
              </span>
              <p style={{ margin: 0, fontSize: '13px', color: '#9f1239', lineHeight: 1.5 }}>
                {laporan.catatan_revisi}
              </p>
            </div>
          )}

          {/* Riwayat Revisi */}
          {laporan.riwayat_revisi && laporan.riwayat_revisi.length > 0 && (
            <div style={{ background: '#f8fafc', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '16px', marginBottom: '18px' }}>
              <span style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#475569', letterSpacing: '0.5px', marginBottom: '10px' }}>
                RIWAYAT TAUTAN REVISI:
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {laporan.riwayat_revisi.map((rev, idx) => (
                  <div key={idx} style={{ padding: '10px 12px', backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#4f46e5' }}>Revisi #{rev.id_revisi || idx + 1}</div>
                      <a href={rev.link_google_doc} target="_blank" rel="noreferrer" style={{ fontSize: '11.5px', color: '#2563eb', wordBreak: 'break-all' }}>
                        {rev.link_google_doc}
                      </a>
                    </div>
                    <span style={{ fontSize: '11px', color: '#94a3b8', flexShrink: 0, marginLeft: '12px' }}>{formatDateTime(rev.tanggal_revisi)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Penilaian Section jika sudah dinilai */}
          {(laporan.nilai_laporan || laporan.poin_nilai || (laporan.penilaian && laporan.penilaian.length > 0)) && (
            <div style={{ background: '#ecfdf5', borderRadius: '14px', border: '1px solid #a7f3d0', padding: '16px', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#047857', letterSpacing: '0.5px' }}>
                    HASIL EVALUASI PEMBIMBING:
                  </span>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#065f46', marginTop: '4px' }}>
                    {(() => {
                      const rawScore = laporan.nilai_laporan ?? laporan.penilaian?.[0]?.nilai_akhir;
                      const predicate = laporan.poin_nilai || laporan.penilaian?.[0]?.poin_nilai || '';
                      if (rawScore !== null && rawScore !== undefined && rawScore !== '') {
                        const formatted = Number.isInteger(Number(rawScore)) ? String(rawScore) : Number(rawScore).toFixed(2);
                        return predicate ? `${formatted} — ${predicate}` : formatted;
                      }
                      return predicate || 'Sudah Dinilai';
                    })()}
                  </div>
                  {laporan.penilaian && laporan.penilaian[0]?.catatan && (
                    <div style={{ fontSize: '12px', color: '#047857', marginTop: '4px' }}>
                      Catatan: "{laporan.penilaian[0].catatan}"
                    </div>
                  )}
                </div>
                <span style={{ background: '#10b981', color: '#ffffff', padding: '5px 12px', borderRadius: '9999px', fontWeight: 700, fontSize: '11.5px' }}>
                  Lulus / Disetujui
                </span>
              </div>
            </div>
          )}

          {/* Moderasi Pembimbing */}
          {showStatus && canModerate && (
            <div style={{ background: '#ffffff', borderRadius: '14px', border: '1.5px solid #cbd5e1', padding: '16px' }}>
              <label htmlFor="laporan-status" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Ubah Status Laporan
              </label>
              <select
                id="laporan-status"
                className="form-control"
                value={selectedStatus}
                onChange={(event) => {
                  setSelectedStatus(event.target.value);
                  setReviewValidationError('');
                }}
                style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1.5px solid #cbd5e1', padding: '0 12px', fontSize: '13px' }}
              >
                <option value="Menunggu Review">Menunggu Review</option>
                <option value="Revisi">Revisi</option>
                <option value="Disetujui">Disetujui</option>
              </select>
              {selectedStatus === 'Revisi' && (
                <div style={{ marginTop: '12px' }}>
                  <label htmlFor="catatan-revisi" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Catatan revisi untuk peserta
                  </label>
                  <textarea
                    id="catatan-revisi"
                    className="form-control"
                    value={catatanRevisi}
                    onChange={(event) => {
                      setCatatanRevisi(event.target.value);
                      setReviewValidationError('');
                    }}
                    rows={4}
                    placeholder="Jelaskan bagian laporan yang perlu diperbaiki..."
                    style={{ width: '100%', resize: 'vertical', boxSizing: 'border-box' }}
                  />
                </div>
              )}
              {reviewValidationError && <p role="alert" style={{ color: '#b91c1c', fontSize: '12px', marginTop: '6px' }}>{reviewValidationError}</p>}
              {statusError && <p role="alert" style={{ color: '#b91c1c', fontSize: '12px', marginTop: '6px' }}>{statusError}</p>}
              {statusNotice && <p role="status" style={{ color: '#15803d', fontSize: '12px', fontWeight: 600, marginTop: '6px', marginBottom: 0 }}>{statusNotice}</p>}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid #f1f5f9',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
            flexShrink: 0
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '9px 20px',
              borderRadius: '10px',
              background: '#ffffff',
              border: '1.5px solid #cbd5e1',
              color: '#334155',
              fontSize: '13px',
              fontWeight: 650,
              cursor: 'pointer'
            }}
          >
            Tutup
          </button>
          {showStatus && canModerate && (
            <button
              type="button"
              onClick={handleSaveStatus}
              disabled={!selectedStatus || isSavingStatus}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 20px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                border: 'none',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                cursor: !selectedStatus || isSavingStatus ? 'not-allowed' : 'pointer'
              }}
            >
              {isSavingStatus ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
