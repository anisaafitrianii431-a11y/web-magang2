/**
 * Format bytes to human readable format (KB, MB)
 */
export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Kompres gambar (Pas Foto / Gambar scan) hingga mendekati batas ukuran yang dipilih.
 * Menggunakan HTML5 Canvas dengan adaptive quality & dimension scaling
 */
export async function compressImageToTarget(file, options = {}) {
  const {
    targetSizeKb = 500,
    maxWidth = 800,
    maxHeight = 1000,
    outputType = 'image/jpeg'
  } = options;

  const targetSizeBytes = targetSizeKb * 1024;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid atau rusak.'));
      img.onload = async () => {
        try {
          let width = img.width;
          let height = img.height;

          // Resize jika resolusi terlalu raksasa (misal foto kamera 4000x3000px)
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');

          // Latar belakang putih untuk gambar transparan (PNG)
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          // Turunkan kualitas secukupnya untuk memenuhi batas ukuran yang dipilih.
          let minQuality = 0.2;
          let maxQuality = 0.92;
          let bestBlob = null;

          const testBlob = (q) => new Promise((res) => canvas.toBlob(res, outputType, q));

          let blob = await testBlob(maxQuality);
          if (blob && blob.size <= targetSizeBytes) {
            bestBlob = blob;
          } else {
            // Cari kualitas tertinggi yang masih mendekati batas ukuran.
            for (let i = 0; i < 5; i++) {
              const midQuality = (minQuality + maxQuality) / 2;
              blob = await testBlob(midQuality);
              if (blob && blob.size <= targetSizeBytes) {
                bestBlob = blob;
                minQuality = midQuality;
              } else if (blob) {
                maxQuality = midQuality;
                bestBlob = blob;
              }
            }

            // Jika masih terlalu besar, kecilkan dimensi gambar.
            if (bestBlob && bestBlob.size > targetSizeBytes) {
              const scaleDownRatio = Math.sqrt(targetSizeBytes / bestBlob.size) * 0.95;
              const scaledW = Math.max(200, Math.round(width * scaleDownRatio));
              const scaledH = Math.max(260, Math.round(height * scaleDownRatio));
              
              const scaledCanvas = document.createElement('canvas');
              scaledCanvas.width = scaledW;
              scaledCanvas.height = scaledH;
              const sCtx = scaledCanvas.getContext('2d');
              sCtx.fillStyle = '#ffffff';
              sCtx.fillRect(0, 0, scaledW, scaledH);
              sCtx.drawImage(img, 0, 0, scaledW, scaledH);

              const fallbackBlob = await new Promise((res) => scaledCanvas.toBlob(res, outputType, 0.72));
              if (fallbackBlob) bestBlob = fallbackBlob;
            }
          }

          const finalBlob = bestBlob || blob;
          const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
          const compressedFile = new File([finalBlob], cleanName, {
            type: outputType,
            lastModified: Date.now()
          });

          // Safety check: jika kompresi menghasilkan file rusak/0 byte, pakai file asli
          const validFile = (compressedFile && compressedFile.size > 500) ? compressedFile : file;

          resolve({
            file: validFile,
            originalSize: file.size,
            compressedSize: validFile.size,
            isUnderTarget: validFile.size <= targetSizeBytes,
            originalSizeFormatted: formatFileSize(file.size),
            compressedSizeFormatted: formatFileSize(validFile.size),
            savedPercent: Math.max(0, Math.round((1 - validFile.size / file.size) * 100))
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function renderPdfAtQuality(file, scale, quality, PDFDocument, pdfjsLib) {
  const source = await pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer())
  }).promise;
  const compressedDocument = await PDFDocument.create();

  try {
    for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber++) {
      const sourcePage = await source.getPage(pageNumber);
      const pageSize = sourcePage.getViewport({ scale: 1 });
      const renderScale = Math.min(scale, 2000 / Math.max(pageSize.width, pageSize.height));
      const viewport = sourcePage.getViewport({ scale: renderScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Browser tidak dapat menyiapkan kanvas untuk kompresi PDF.');
      }

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await sourcePage.render({ canvasContext: context, viewport }).promise;

      const imageBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Halaman PDF gagal dikompresi.'));
        }, 'image/jpeg', quality);
      });

      const image = await compressedDocument.embedJpg(await imageBlob.arrayBuffer());
      const page = compressedDocument.addPage([pageSize.width, pageSize.height]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: pageSize.width,
        height: pageSize.height
      });

      sourcePage.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    const bytes = await compressedDocument.save({ useObjectStreams: true });
    return new File([bytes], file.name, {
      type: 'application/pdf',
      lastModified: Date.now()
    });
  } finally {
    await source.destroy();
  }
}

/**
 * Compress oversized PDFs by optimizing their structure first, then reducing
 * rendered page resolution and JPEG quality only when needed.
 */
export async function optimizePdf(file, maxFileSizeKb = 5120) {
  const maxSizeBytes = maxFileSizeKb * 1024;
  if (file.size <= maxSizeBytes) {
    return {
      file,
      originalSize: file.size,
      compressedSize: file.size,
      isUnderTarget: true,
      originalSizeFormatted: formatFileSize(file.size),
      compressedSizeFormatted: formatFileSize(file.size),
      savedPercent: 0
    };
  }

  const [{ PDFDocument }, pdfjsLib, workerModule] = await Promise.all([
    import('pdf-lib'),
    import('pdfjs-dist/legacy/build/pdf'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.js?url')
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  const sourceDocument = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const optimizedBytes = await sourceDocument.save({ useObjectStreams: true });
  let bestFile = optimizedBytes.byteLength < file.size
    ? new File([optimizedBytes], file.name, { type: 'application/pdf', lastModified: Date.now() })
    : file;

  if (bestFile.size > maxSizeBytes) {
    let scale = 1.5;
    let quality = 0.82;

    for (let attempt = 0; attempt < 10; attempt++) {
      const compressedFile = await renderPdfAtQuality(file, scale, quality, PDFDocument, pdfjsLib);
      if (compressedFile.size < bestFile.size) bestFile = compressedFile;
      if (compressedFile.size <= maxSizeBytes) {
        bestFile = compressedFile;
        break;
      }

      const ratio = Math.sqrt(maxSizeBytes / compressedFile.size) * 0.92;
      const nextScale = Math.max(0.25, Math.min(scale * 0.88, scale * ratio));
      const nextQuality = Math.max(0.35, quality - 0.06);
      if (nextScale === scale && nextQuality === quality) break;
      scale = nextScale;
      quality = nextQuality;
    }
  }

  return {
    file: bestFile,
    originalSize: file.size,
    compressedSize: bestFile.size,
    isUnderTarget: bestFile.size <= maxSizeBytes,
    originalSizeFormatted: formatFileSize(file.size),
    compressedSizeFormatted: formatFileSize(bestFile.size),
    savedPercent: Math.max(0, Math.round((1 - bestFile.size / file.size) * 100))
  };
}

/**
 * Konversi gambar scan surat pengantar menjadi PDF A4.
 */
export async function convertScanImageToCompressedPdf(imageFile, targetSizeKb = 500) {
  const imageCompression = await compressImageToTarget(imageFile, {
    targetSizeKb: Math.round(targetSizeKb * 0.8),
    maxWidth: 1200,
    maxHeight: 1600
  });

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  // Standard A4: 595.28 x 841.89 points
  const page = pdfDoc.addPage([595.28, 841.89]);
  const imageBuffer = await imageCompression.file.arrayBuffer();
  const imageBytes = new Uint8Array(imageBuffer);
  const embeddedImage = await pdfDoc.embedJpg(imageBytes);

  const { width: imgW, height: imgH } = embeddedImage;
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 20;

  const maxWidth = pageWidth - margin * 2;
  const maxHeight = pageHeight - margin * 2;
  const ratio = Math.min(maxWidth / imgW, maxHeight / imgH);

  const finalW = imgW * ratio;
  const finalH = imgH * ratio;
  const x = (pageWidth - finalW) / 2;
  const y = (pageHeight - finalH) / 2;

  page.drawImage(embeddedImage, {
    x,
    y,
    width: finalW,
    height: finalH
  });

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const pdfName = imageFile.name.replace(/\.[^/.]+$/, '') + '_surat_pengantar.pdf';
  const pdfFile = new File([pdfBytes], pdfName, {
    type: 'application/pdf',
    lastModified: Date.now()
  });

  const validFile = (pdfFile && pdfFile.size > 500) ? pdfFile : imageFile;

  return {
    file: validFile,
    originalSize: imageFile.size,
    compressedSize: validFile.size,
    isUnderTarget: validFile.size <= (targetSizeKb * 1024),
    originalSizeFormatted: formatFileSize(imageFile.size),
    compressedSizeFormatted: formatFileSize(validFile.size),
    savedPercent: Math.max(0, Math.round((1 - validFile.size / imageFile.size) * 100))
  };
}

/**
 * Kompresi gambar di dalam dokumen .docx (word/media/*) termasuk konversi PNG/WEBP besar ke JPEG
 * sambil memperbarui referensi .rels & [Content_Types].xml agar tetap valid di Microsoft Word.
 */
export async function optimizeDocx(file, options = {}) {
  const {
    minImageKb = 40,
    targetImageKb = 160,
    maxWidth = 1200,
    maxHeight = 1200
  } = options;

  try {
    const { default: JSZip } = await import('jszip');
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);

    const mediaPaths = Object.keys(zip.files).filter((path) => {
      const entry = zip.files[path];
      return !entry.dir && /^word\/media\/.+\.(jpe?g|png|webp)$/i.test(path);
    });

    if (mediaPaths.length === 0) {
      return {
        file,
        originalSize: file.size,
        compressedSize: file.size,
        isUnderTarget: true,
        originalSizeFormatted: formatFileSize(file.size),
        compressedSizeFormatted: formatFileSize(file.size),
        savedPercent: 0
      };
    }

    let modified = false;
    const renamedMap = {}; // oldName -> newName (basename inside word/media/)

    for (const path of mediaPaths) {
      const origBytes = await zip.files[path].async('uint8array');
      if (origBytes.byteLength < minImageKb * 1024) continue;

      const ext = path.split('.').pop().toLowerCase();
      const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
      const oldBase = path.split('/').pop();
      const imgFile = new File([origBytes], oldBase, { type: mime });

      const compressed = await compressImageToTarget(imgFile, {
        targetSizeKb: targetImageKb,
        maxWidth,
        maxHeight,
        outputType: 'image/jpeg'
      });

      if (compressed?.file && compressed.file.size > 200 && compressed.file.size < origBytes.byteLength) {
        const nextBytes = new Uint8Array(await compressed.file.arrayBuffer());
        if (ext === 'jpg' || ext === 'jpeg') {
          zip.file(path, nextBytes);
          modified = true;
        } else {
          let newBase = oldBase.replace(/\.[^/.]+$/, '.jpg');
          let newPath = `word/media/${newBase}`;
          if (zip.files[newPath] && newPath !== path) {
            newBase = oldBase.replace(/\.[^/.]+$/, '_cmp.jpg');
            newPath = `word/media/${newBase}`;
          }
          zip.remove(path);
          zip.file(newPath, nextBytes);
          renamedMap[oldBase] = newBase;
          modified = true;
        }
      }
    }

    if (!modified) {
      return {
        file,
        originalSize: file.size,
        compressedSize: file.size,
        isUnderTarget: true,
        originalSizeFormatted: formatFileSize(file.size),
        compressedSizeFormatted: formatFileSize(file.size),
        savedPercent: 0
      };
    }

    // Perbarui referensi .rels dan [Content_Types].xml jika ada file PNG/WEBP yang dikonversi ke .jpg
    const renamedEntries = Object.entries(renamedMap);
    if (renamedEntries.length > 0) {
      const relsPaths = Object.keys(zip.files).filter((p) => /^word\/_rels\/.*\.rels$/i.test(p));
      for (const relPath of relsPaths) {
        let relXml = await zip.files[relPath].async('string');
        let relChanged = false;
        for (const [oldBase, newBase] of renamedEntries) {
          if (relXml.includes(`media/${oldBase}`)) {
            relXml = relXml.split(`media/${oldBase}`).join(`media/${newBase}`);
            relChanged = true;
          }
        }
        if (relChanged) {
          zip.file(relPath, relXml);
        }
      }

      if (zip.files['[Content_Types].xml']) {
        let ctXml = await zip.files['[Content_Types].xml'].async('string');
        if (!/Extension=["']jpg["']/i.test(ctXml)) {
          ctXml = ctXml.replace(
            /<\/Types>/i,
            '<Default Extension="jpg" ContentType="image/jpeg"/></Types>'
          );
        }
        for (const [oldBase, newBase] of renamedEntries) {
          if (ctXml.includes(`/word/media/${oldBase}`)) {
            ctXml = ctXml.split(`/word/media/${oldBase}`).join(`/word/media/${newBase}`);
          }
        }
        zip.file('[Content_Types].xml', ctXml);
      }
    }

    const outBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });

    const outFile = (outBlob && outBlob.size > 1000 && outBlob.size < file.size)
      ? new File([outBlob], file.name, {
          type: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          lastModified: Date.now()
        })
      : file;

    return {
      file: outFile,
      originalSize: file.size,
      compressedSize: outFile.size,
      isUnderTarget: outFile.size < file.size,
      originalSizeFormatted: formatFileSize(file.size),
      compressedSizeFormatted: formatFileSize(outFile.size),
      savedPercent: Math.max(0, Math.round((1 - outFile.size / file.size) * 100))
    };
  } catch (err) {
    console.warn('Kompresi DOCX gagal, menggunakan berkas asli:', err);
    return {
      file,
      originalSize: file.size,
      compressedSize: file.size,
      isUnderTarget: true,
      originalSizeFormatted: formatFileSize(file.size),
      compressedSizeFormatted: formatFileSize(file.size),
      savedPercent: 0
    };
  }
}

function buildVideoResult(originalFile, nextFile) {
  const savedPercent = originalFile.size > 0
    ? Math.max(0, Math.round((1 - nextFile.size / originalFile.size) * 100))
    : 0;

  return {
    file: nextFile,
    originalSize: originalFile.size,
    compressedSize: nextFile.size,
    isUnderTarget: nextFile.size <= originalFile.size,
    originalSizeFormatted: formatFileSize(originalFile.size),
    compressedSizeFormatted: formatFileSize(nextFile.size),
    savedPercent,
  };
}

function pickSupportedVideoRecorderFormat() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', type: 'video/mp4' },
    { mimeType: 'video/mp4', ext: 'mp4', type: 'video/mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', type: 'video/webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', type: 'video/webm' },
    { mimeType: 'video/webm', ext: 'webm', type: 'video/webm' },
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate.mimeType)) || null;
}

/**
 * Kompresi video di sisi browser (downscale ke maks. 720p & batasi bitrate)
 * agar penggunaan penyimpanan server jauh lebih hemat.
 */
export async function compressVideo(file, options = {}) {
  const {
    maxWidth = 1280,
    maxHeight = 720,
    videoBitsPerSecond = 800_000,
    audioBitsPerSecond = 64_000,
    fps = 24,
    skipBelowMb = 2,
    onProgress,
    signal,
  } = options;

  const format = pickSupportedVideoRecorderFormat();
  if (!format || typeof document === 'undefined' || signal?.aborted) {
    return buildVideoResult(file, file);
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.playsInline = true;
  video.preload = 'auto';

  let audioCtx = null;
  let combinedStream = null;
  let drawIntervalId = null;

  const cleanup = () => {
    if (drawIntervalId) {
      window.clearInterval(drawIntervalId);
      drawIntervalId = null;
    }
    try {
      video.pause();
    } catch {
      // Ignore pause errors during cleanup
    }
    if (combinedStream) {
      combinedStream.getTracks().forEach((track) => track.stop());
      combinedStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  };

  try {
    await new Promise((resolve, reject) => {
      const onAbort = () => reject(new Error('ABORTED'));
      signal?.addEventListener('abort', onAbort, { once: true });
      video.onloadedmetadata = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      video.onerror = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(new Error('Gagal memuat metadata video.'));
      };
    });

    const sourceWidth = video.videoWidth || maxWidth;
    const sourceHeight = video.videoHeight || maxHeight;
    const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    const targetWidth = Math.max(2, Math.round(sourceWidth * scale) & ~1);
    const targetHeight = Math.max(2, Math.round(sourceHeight * scale) & ~1);

    const minSizeToCompress = skipBelowMb * 1024 * 1024;
    if (file.size <= minSizeToCompress && scale === 1) {
      cleanup();
      return buildVideoResult(file, file);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') {
      cleanup();
      return buildVideoResult(file, file);
    }

    const canvasStream = canvas.captureStream(fps);
    combinedStream = new MediaStream(canvasStream.getVideoTracks());

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const destination = audioCtx.createMediaStreamDestination();
        source.connect(destination);
        destination.stream.getAudioTracks().forEach((track) => combinedStream.addTrack(track));
      } catch {
        // Video tanpa audio atau AudioContext diblokir -> lanjut video saja
      }
    }

    const chunks = [];
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: format.mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond,
    });

    const compressedBlob = await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err, blob = null) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(err);
        else resolve(blob);
      };

      const onAbort = () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // Ignore stop error on abort
        }
        finish(new Error('ABORTED'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = () => finish(new Error('Gagal merekam hasil kompresi video.'));
      recorder.onstop = () => {
        if (signal?.aborted) {
          finish(new Error('ABORTED'));
          return;
        }
        finish(null, new Blob(chunks, { type: format.type }));
      };

      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const drawFrame = () => {
        if (signal?.aborted) return;
        ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
        if (duration > 0 && typeof onProgress === 'function') {
          onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
        }
      };

      video.onended = () => {
        drawFrame();
        if (typeof onProgress === 'function') onProgress(100);
        if (drawIntervalId) {
          window.clearInterval(drawIntervalId);
          drawIntervalId = null;
        }
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      video.onerror = () => finish(new Error('Pemutaran video gagal saat kompresi.'));

      recorder.start(500);
      drawFrame();
      drawIntervalId = window.setInterval(drawFrame, Math.round(1000 / fps));
      video.play().catch((err) => finish(err));
    });

    cleanup();

    if (!compressedBlob || compressedBlob.size <= 1024 || compressedBlob.size >= file.size) {
      return buildVideoResult(file, file);
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const compressedFile = new File([compressedBlob], `${baseName}.${format.ext}`, {
      type: format.type,
      lastModified: Date.now(),
    });

    return buildVideoResult(file, compressedFile);
  } catch (err) {
    cleanup();
    if (err?.message !== 'ABORTED') {
      console.warn('Kompresi video gagal, menggunakan berkas asli:', err);
    }
    return buildVideoResult(file, file);
  }
}
