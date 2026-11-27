import { useEffect, useState } from 'react';
import api from '../services/api';

const endpoint = '/v1/laporan-magang';
const signaturePlacement = { x: 64, y: 6, width: 30, height: 18 };

export default function FinalisasiLaporanModal({
  laporan,
  onClose,
  onSave,
  isSaving,
  submitError,
}) {
  const [sourcePdf, setSourcePdf] = useState(null);
  const [signature, setSignature] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [showFullScreen, setShowFullScreen] = useState(false);
  const [generatedFile, setGeneratedFile] = useState(null);
  const [isLoadingSource, setIsLoadingSource] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('PDF yang diunggah');
  const [error, setError] = useState('');
  const googleDocAvailable = Boolean(
    laporan.link_google_doc || laporan.riwayat_revisi?.some((revision) => revision.link_google_doc)
  );

  const setSourceDocument = async (bytes, label) => {
    const { PDFDocument } = await import('pdf-lib');
    const document = await PDFDocument.load(bytes);
    const totalPages = document.getPageCount();
    if (totalPages < 1) throw new Error('PDF laporan tidak memiliki halaman.');

    setSourcePdf(bytes);
    setPageCount(totalPages);
    setSourceLabel(label);
  };

  useEffect(() => {
    let active = true;
    const loadSourcePdf = async () => {
      try {
        const useGoogleDoc = !laporan.file_laporan_pdf && googleDocAvailable;
        const response = await api.get(
          useGoogleDoc
            ? `${endpoint}/${laporan.id_laporan}/google-doc-pdf`
            : `${endpoint}/${laporan.id_laporan}/download?source=1`,
          { responseType: 'blob' }
        );
        const bytes = new Uint8Array(await response.data.arrayBuffer());
        if (active) {
          await setSourceDocument(
            bytes,
            useGoogleDoc ? 'Google Docs/Drive versi terbaru' : 'PDF yang diunggah'
          );
        }
      } catch (requestError) {
        if (active) {
          let responseData = requestError.response?.data;
          if (responseData instanceof Blob) {
            try {
              responseData = JSON.parse(await responseData.text());
            } catch {
              responseData = null;
            }
          }
          setError(responseData?.message || 'PDF laporan sumber gagal dimuat.');
        }
      } finally {
        if (active) setIsLoadingSource(false);
      }
    };

    loadSourcePdf();

    return () => {
      active = false;
    };
  }, [laporan.file_laporan_pdf, laporan.id_laporan, googleDocAvailable]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const clearPreview = () => {
    setGeneratedFile(null);
    setPreviewUrl('');
  };

  const handleLoadGoogleDocPdf = async () => {
    setIsLoadingSource(true);
    setError('');
    clearPreview();

    try {
      const response = await api.get(`${endpoint}/${laporan.id_laporan}/google-doc-pdf`, {
        responseType: 'blob',
      });
      const bytes = new Uint8Array(await response.data.arrayBuffer());
      await setSourceDocument(bytes, 'Google Docs/Drive versi terbaru');
    } catch (requestError) {
      const responseData = requestError.response?.data;
      const message = responseData instanceof Blob
        ? (await responseData.text()).match(/"message"\s*:\s*"([^"]+)"/)?.[1]
        : responseData?.message;
      setError(message || 'PDF terbaru dari Google Docs/Drive gagal dimuat. Periksa izin berbagi dokumen.');
    } finally {
      setIsLoadingSource(false);
    }
  };

  const generateFinalPdf = async () => {
    if (!sourcePdf) {
      setError('PDF laporan sumber belum siap.');
      return null;
    }
    if (!signature) {
      setError('Unggah foto tanda tangan yang sudah berada di atas stempel terlebih dahulu.');
      return null;
    }

    try {
      const { PDFDocument } = await import('pdf-lib');
      const document = await PDFDocument.load(sourcePdf);
      const pages = document.getPages();

      const addImage = async (file, placement) => {
        const page = pages[pages.length - 1];
        if (!page) throw new Error('Halaman tujuan tanda tangan tidak valid.');
        const bytes = await file.arrayBuffer();
        const image = file.type === 'image/png'
          ? await document.embedPng(bytes)
          : file.type === 'image/jpeg' || file.type === 'image/jpg'
            ? await document.embedJpg(bytes)
            : null;
        if (!image) throw new Error('Gunakan foto tanda tangan PNG atau JPG.');

        const { width, height } = page.getSize();
        const imageSize = image.scaleToFit(
          width * placement.width / 100,
          height * placement.height / 100
        );
        page.drawImage(image, {
          x: width * placement.x / 100,
          y: height * placement.y / 100,
          ...imageSize,
        });
      };

      await addImage(signature, signaturePlacement);
      const bytes = await document.save();
      return new Blob([bytes], { type: 'application/pdf' });
    } catch (generationError) {
      setError(generationError.message || 'PDF final gagal dibuat. Pastikan PDF laporan tidak rusak atau terkunci.');
      return null;
    }
  };

  const handlePreview = async () => {
    setError('');
    setIsGenerating(true);
    try {
      const file = await generateFinalPdf();
      if (!file) return;
      setGeneratedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!generatedFile) return;
    const fileUrl = URL.createObjectURL(generatedFile);
    const link = document.createElement('a');
    link.href = fileUrl;
    link.download = `laporan-final-${laporan.id_laporan}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 30000);
  };

  const handleSave = async () => {
    setError('');
    setIsGenerating(true);
    try {
      const file = generatedFile || await generateFinalPdf();
      if (!file) return;

      if (!generatedFile) {
        setGeneratedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
      }

      const formData = new FormData();
      formData.append('file', file, `laporan-final-${laporan.id_laporan}.pdf`);
      const saved = await onSave(formData);
      if (saved) onClose();
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '2rem' }}>
      <div className="modal-content" style={{ maxWidth: '95%', maxHeight: '95vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <h3 className="modal-title">Tanda Tangan & PDF Final</h3>
          <button className="modal-close-btn" onClick={onClose} disabled={isSaving}>&times;</button>
        </div>

        <div className="modal-body">
          <p style={{ color: '#475569', marginTop: 0 }}>
            {laporan.judul_laporan} — foto tanda tangan yang sudah berada di atas stempel otomatis ditempatkan pada halaman terakhir.
          </p>
          <p style={{ color: '#475569', marginTop: '-0.5rem' }}>
            Sumber PDF: <strong>{sourceLabel}</strong>
          </p>
          {(error || submitError) && (
            <p role="alert" style={{ color: '#b91c1c' }}>{error || submitError}</p>
          )}

          {googleDocAvailable && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleLoadGoogleDocPdf}
              disabled={isLoadingSource || isSaving}
              style={{ marginBottom: '1rem' }}
            >
              {isLoadingSource ? 'Memuat PDF...' : 'Gunakan versi terbaru dari Google Docs/Drive'}
            </button>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="signature-image">Foto tanda tangan di atas stempel (PNG/JPG)</label>
            <input
              id="signature-image"
              className="form-control"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(event) => {
                setSignature(event.target.files?.[0] || null);
                clearPreview();
              }}
            />
          </div>


          {generatedFile && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDownload}
              style={{ marginLeft: '0.5rem' }}
            >
              Unduh PDF Final
            </button>
          )}

          {previewUrl && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <h4 style={{ margin: 0 }}>Pratinjau PDF final</h4>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowFullScreen(true)}
                >
                  Buka Layar Penuh
                </button>
              </div>
              <iframe
                title="Pratinjau PDF final"
                src={previewUrl}
                style={{ width: '100%', height: '90vh', maxHeight: '90vh', border: '1px solid #cbd5e1', borderRadius: '8px' }}
              />
            </div>
          )}
          {showFullScreen && previewUrl && (
            <div
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                width: '100vw',
                height: '100vh',
                backgroundColor: 'rgba(0, 0, 0, 0.85)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 10000,
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                style={{ position: 'absolute', top: '1rem', right: '1rem', fontSize: '1.25rem', zIndex: 10001 }}
                onClick={() => setShowFullScreen(false)}
                title="Tutup Layar Penuh"
              >
                ✕
              </button>
              <iframe
                title="Pratinjau PDF Layar Penuh"
                src={previewUrl}
                style={{ width: '95%', height: '95%', border: 'none', borderRadius: '8px', backgroundColor: '#ffffff' }}
              />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSaving}>Batal</button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={isLoadingSource || !sourcePdf || isSaving || isGenerating}>
            {isSaving ? 'Menyimpan...' : isGenerating ? 'Membuat PDF...' : 'Simpan PDF Final'}
          </button>
        </div>
      </div>
    </div>
  );
}
