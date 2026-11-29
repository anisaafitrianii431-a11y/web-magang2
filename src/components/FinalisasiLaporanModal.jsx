import { useEffect, useRef, useState } from 'react';
import api from '../services/api';

const endpoint = '/v1/laporan-magang';
const defaultPlacement = { page: 0, x: 64, y: 76, width: 30, height: 18 };

export default function FinalisasiLaporanModal({
  laporan,
  onClose,
  onSave,
  isSaving,
  submitError,
}) {
  const [sourcePdf, setSourcePdf] = useState(null);
  const [signature, setSignature] = useState(null);
  const [signatureUrl, setSignatureUrl] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [placement, setPlacement] = useState(() => ({
    ...defaultPlacement,
    ...(laporan.final_pdf_placement || {}),
  }));
  const [assetsConfigured, setAssetsConfigured] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [generatedFile, setGeneratedFile] = useState(null);
  const [isLoadingSource, setIsLoadingSource] = useState(true);
  const [isLoadingAssets, setIsLoadingAssets] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('PDF yang diunggah');
  const [error, setError] = useState('');
  const canvasRef = useRef(null);
  const placementStageRef = useRef(null);
  const dragRef = useRef(null);
  const placementInitializedRef = useRef(false);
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
    const savedPlacement = laporan.final_pdf_placement || {};
    const currentPlacement = placementInitializedRef.current ? placement : {
      ...defaultPlacement,
      ...savedPlacement,
      page: Number(savedPlacement.page ?? totalPages - 1),
    };
    const nextPlacement = {
      ...currentPlacement,
      page: Math.min(Math.max(Number(currentPlacement.page), 0), totalPages - 1),
    };
    placementInitializedRef.current = true;
    setPlacement(nextPlacement);
  };

  useEffect(() => {
    let active = true;
    const loadAssets = async () => {
      try {
        const response = await api.get(`${endpoint}/pdf-assets`);
        const configured = Boolean(response.data?.data?.configured);

        if (configured) {
          const signatureResponse = await api.get(`${endpoint}/pdf-assets/signature`, {
            responseType: 'blob',
          });
          if (!active) return;

          setSignature(new File(
            [signatureResponse.data],
            'signature',
            { type: signatureResponse.data.type || 'image/png' }
          ));
        }

        if (active) setAssetsConfigured(configured);
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || 'Foto tanda tangan gagal dimuat.');
        }
      } finally {
        if (active) setIsLoadingAssets(false);
      }
    };

    void loadAssets();
    return () => {
      active = false;
    };
  }, []);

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

  useEffect(() => {
    if (!signature) {
      setSignatureUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(signature);
    setSignatureUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [signature]);

  useEffect(() => {
    if (!sourcePdf || !canvasRef.current || pageCount < 1) return undefined;
    let cancelled = false;
    let renderTask;
    let loadingTask;

    const renderPage = async () => {
      try {
        const [pdfjsLib, workerModule] = await Promise.all([
          import('pdfjs-dist/legacy/build/pdf'),
          import('pdfjs-dist/legacy/build/pdf.worker.min.js?url'),
        ]);
        if (cancelled) return;
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(sourcePdf) });
        const pdf = await loadingTask.promise;
        const page = await pdf.getPage(placement.page + 1);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(1.25, 820 / baseViewport.width);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
      } catch (renderError) {
        if (!cancelled && renderError?.name !== 'RenderingCancelledException') {
          setError('Pratinjau halaman PDF gagal dimuat. Coba muat ulang sumber PDF.');
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      loadingTask?.destroy();
    };
  }, [sourcePdf, pageCount, placement.page]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const clearPreview = () => {
    setGeneratedFile(null);
    setPreviewUrl('');
  };

  const handlePlacementPointerDown = (event, mode) => {
    if (!placementStageRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = placementStageRef.current.getBoundingClientRect();
    dragRef.current = {
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      stageWidth: rect.width,
      stageHeight: rect.height,
      placement: { ...placement },
    };
    clearPreview();
  };

  const handlePlacementPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = ((event.clientX - drag.startX) / drag.stageWidth) * 100;
    const dy = ((event.clientY - drag.startY) / drag.stageHeight) * 100;
    if (drag.mode === 'move') {
      setPlacement({
        ...drag.placement,
        x: Math.min(Math.max(drag.placement.x + dx, 0), 100 - drag.placement.width),
        y: Math.min(Math.max(drag.placement.y + dy, 0), 100 - drag.placement.height),
      });
      return;
    }
    setPlacement({
      ...drag.placement,
      width: Math.min(Math.max(drag.placement.width + dx, 8), 100 - drag.placement.x),
      height: Math.min(Math.max(drag.placement.height + dy, 6), 100 - drag.placement.y),
    });
  };

  const handlePlacementPointerUp = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handlePlacementPageChange = (page) => {
    setPlacement((current) => ({ ...current, page }));
    clearPreview();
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
    if (isLoadingAssets) {
      setError('Pengaturan foto tanda tangan masih dimuat.');
      return null;
    }
    if (!signature) {
      setError('Unggah foto tanda tangan yang sudah berada di atas stempel untuk mengaktifkan penggunaan otomatis.');
      return null;
    }

    try {
      const { PDFDocument } = await import('pdf-lib');
      const document = await PDFDocument.load(sourcePdf);
      const pages = document.getPages();

      const addImage = async (file, imagePlacement) => {
        const page = pages[imagePlacement.page];
        if (!page) throw new Error('Halaman tujuan tanda tangan tidak valid.');
        const bytes = await file.arrayBuffer();
        const image = file.type === 'image/png'
          ? await document.embedPng(bytes)
          : file.type === 'image/jpeg' || file.type === 'image/jpg'
            ? await document.embedJpg(bytes)
            : null;
        if (!image) throw new Error('Gunakan foto tanda tangan PNG atau JPG.');

        const { width, height } = page.getSize();
        const boxWidth = width * imagePlacement.width / 100;
        const boxHeight = height * imagePlacement.height / 100;
        const imageSize = image.scaleToFit(boxWidth, boxHeight);
        page.drawImage(image, {
          x: width * imagePlacement.x / 100 + (boxWidth - imageSize.width) / 2,
          y: height * (100 - imagePlacement.y - imagePlacement.height) / 100 + (boxHeight - imageSize.height) / 2,
          ...imageSize,
        });
      };

      await addImage(signature, placement);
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
    if (!generatedFile) {
      setError('Buat dan periksa pratinjau PDF final sebelum menyimpannya.');
      return;
    }
    setIsGenerating(true);
    try {
      if (!assetsConfigured) {
        if (!signature) {
          setError('Unggah foto tanda tangan yang sudah berada di atas stempel untuk mengaktifkan penggunaan otomatis.');
          return;
        }

        const formData = new FormData();
        formData.append('signature', signature);
        try {
          await api.post(`${endpoint}/pdf-assets`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          setAssetsConfigured(true);
        } catch (requestError) {
          const validationErrors = requestError.response?.data?.errors;
          setError(validationErrors
            ? Object.values(validationErrors).flat().join(' ')
            : requestError.response?.data?.message || 'Foto tanda tangan gagal disimpan.');
          return;
        }
      }

      const formData = new FormData();
      formData.append('file', generatedFile, `laporan-final-${laporan.id_laporan}.pdf`);
      formData.append('placement', JSON.stringify(placement));
      const saved = await onSave(formData);
      if (saved) onClose();
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '900px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <h3 className="modal-title">Tanda Tangan & PDF Final</h3>
          <button className="modal-close-btn" onClick={onClose} disabled={isSaving}>&times;</button>
        </div>

        <div className="modal-body">
          <p style={{ display: 'none' }}>
            {laporan.judul_laporan} — foto tanda tangan yang sudah berada di atas stempel otomatis ditempatkan pada halaman terakhir.
          </p>
          <p style={{ color: '#475569', marginTop: 0 }}>
            Pilih halaman laporan, lalu geser dan ubah ukuran gambar tanda tangan serta stempel sesuai posisi yang diinginkan.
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

          {isLoadingAssets ? (
            <p style={{ color: '#475569' }}>Memuat pengaturan foto tanda tangan...</p>
          ) : assetsConfigured ? (
            <p style={{ color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '0.75rem' }}>
              Gambar tanda tangan dan stempel sudah tersimpan. Atur posisinya secara terpisah untuk laporan ini.
            </p>
          ) : (
            <>
              <p style={{ color: '#475569' }}>
                Unggah foto gabungan tanda tangan dan stempel satu kali. Gambar ini dapat digunakan kembali, sedangkan posisi dan ukurannya diatur untuk setiap laporan.
              </p>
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
            </>
          )}

          {sourcePdf && pageCount > 0 && (
            <section style={{ margin: '1rem 0', padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div>
                  <strong style={{ color: '#0f172a' }}>Atur posisi tanda tangan dan stempel</strong>
                  <div style={{ color: '#64748b', fontSize: '12px', marginTop: '3px' }}>Pilih halaman, seret gambar untuk memindahkan, lalu tarik sudutnya untuk mengubah ukuran.</div>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#334155', fontSize: '13px' }}>
                  Halaman
                  <select
                    value={Math.min(placement.page, pageCount - 1)}
                    onChange={(event) => handlePlacementPageChange(Number(event.target.value))}
                    disabled={isLoadingSource || isSaving || isGenerating}
                    style={{ padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: '7px', background: '#fff' }}
                  >
                    {Array.from({ length: pageCount }, (_, index) => (
                      <option key={index} value={index}>Halaman {index + 1}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div
                ref={placementStageRef}
                onPointerMove={handlePlacementPointerMove}
                onPointerUp={handlePlacementPointerUp}
                onPointerCancel={handlePlacementPointerUp}
                style={{ position: 'relative', width: '100%', maxWidth: '820px', margin: '0 auto', overflow: 'hidden', background: '#e2e8f0', lineHeight: 0, touchAction: 'none' }}
              >
                <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: 'auto', background: '#fff' }} />
                {signatureUrl && (
                  <div
                    onPointerDown={(event) => handlePlacementPointerDown(event, 'move')}
                    style={{ position: 'absolute', left: `${placement.x}%`, top: `${placement.y}%`, width: `${placement.width}%`, height: `${placement.height}%`, border: '2px dashed #4f46e5', boxSizing: 'border-box', cursor: 'move', touchAction: 'none', lineHeight: 'normal' }}
                    title="Seret untuk memindahkan tanda tangan dan stempel"
                  >
                    <img src={signatureUrl} alt="Tanda tangan dan stempel" draggable="false" style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
                    <span
                      onPointerDown={(event) => handlePlacementPointerDown(event, 'resize')}
                      style={{ position: 'absolute', width: '16px', height: '16px', right: '-7px', bottom: '-7px', borderRadius: '50%', border: '2px solid #fff', background: '#4f46e5', cursor: 'nwse-resize', touchAction: 'none' }}
                      title="Tarik untuk mengubah ukuran"
                    />
                  </div>
                )}
                {!signatureUrl && !isLoadingAssets && (
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: '1rem', color: '#64748b', textAlign: 'center', lineHeight: 1.5 }}>
                    Unggah gambar tanda tangan dan stempel untuk mengatur posisinya pada halaman ini.
                  </div>
                )}
              </div>
            </section>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={handlePreview}
            disabled={isLoadingSource || isLoadingAssets || !sourcePdf || !signature || isSaving || isGenerating}
          >
            {isLoadingSource ? 'Memuat PDF sumber...' : isGenerating ? 'Membuat PDF...' : 'Buat / Perbarui Pratinjau'}
          </button>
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
              <h4 style={{ marginBottom: '0.5rem' }}>Pratinjau PDF final</h4>
              <iframe
                title="Pratinjau PDF final"
                src={previewUrl}
                style={{ width: '100%', height: '480px', border: '1px solid #cbd5e1', borderRadius: '8px' }}
              />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSaving}>Batal</button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={isLoadingSource || isLoadingAssets || !sourcePdf || !signature || !generatedFile || isSaving || isGenerating}>
            {isSaving ? 'Menyimpan...' : isGenerating ? 'Membuat PDF...' : 'Simpan PDF Final'}
          </button>
        </div>
      </div>
    </div>
  );
}
