import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import api from '../services/api';
import { splitAssessmentQuestion } from '../utils/assessmentQuestion';

const LETTER_GRADE_SCORES = {
  A: '90',
  B: '75',
  C: '60',
  D: '50',
  E: '40',
};

function getLetterGrade(score) {
  if (score >= 80) return 'A';
  if (score >= 66) return 'B';
  if (score >= 55) return 'C';
  if (score >= 45) return 'D';
  return 'E';
}

function getPredicate(score) {
  if (score >= 80) return 'A (Sangat Baik)';
  if (score >= 66) return 'B (Baik)';
  if (score >= 55) return 'C (Cukup)';
  if (score >= 45) return 'D (Kurang)';
  return 'E (Sangat Kurang)';
}

function formatScore(score) {
  return Number.isInteger(score) ? String(score) : score.toFixed(2);
}

async function loadCampusLogoDataUrl() {
  const response = await fetch('/stt-payakumbuh-logo.png');
  if (!response.ok) throw new Error('Lambang kampus tidak dapat dimuat.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

function getInitialScores(penilaian, criteria) {
  const savedScores = penilaian?.rincian_nilai || {};
  return Object.fromEntries(criteria.map((criterion) => [
    String(criterion.id),
    savedScores[String(criterion.id)]?.nilai ?? savedScores[criterion.kode]?.nilai ?? '',
  ]));
}

function getSavedCriteria(penilaian) {
  const details = penilaian?.rincian_nilai;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];

  return Object.entries(details)
    .filter(([, criterion]) => criterion && criterion.nilai !== undefined && criterion.nilai !== null)
    .map(([id, criterion]) => ({ id, ...criterion }));
}

function hasCompletedAssessment(penilaian) {
  const savedCriteria = getSavedCriteria(penilaian);
  return savedCriteria.length > 0 && savedCriteria.every(({ nilai }) => (
    Number.isFinite(Number(nilai)) && Number(nilai) >= 0 && Number(nilai) <= 100
  ));
}

function isReportReadyForAssessment(participant) {
  if (!participant?.laporan) return false;
  return String(participant.laporan.status_laporan || '').trim().toLowerCase() !== 'revisi';
}

function getApiError(error) {
  const validationErrors = error.response?.data?.errors;
  if (validationErrors) return Object.values(validationErrors).flat().join(' ');
  return error.response?.data?.message || 'Daftar pemagang gagal dimuat.';
}

function isCurrentUserPembimbing() {
  try {
    return String(JSON.parse(localStorage.getItem('user') || 'null')?.role || '').trim().toLowerCase() === 'pembimbing';
  } catch {
    return false;
  }
}

async function requestParticipants() {
  const response = await api.get('/v1/penilaian/peserta');
  const data = response.data?.data;
  if (!Array.isArray(data)) throw new Error('Format data pemagang dari server tidak valid.');
  return data;
}

export default function PenilaianPage({ onSubmit, isSaving, submitError }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [participants, setParticipants] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [selectedParticipant, setSelectedParticipant] = useState(null);
  const [downloadingUserId, setDownloadingUserId] = useState(null);
  const [scores, setScores] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let cancelled = false;

    Promise.all([requestParticipants(), api.get('/v1/master-penilaian/aktif')])
      .then(([data, criteriaResponse]) => {
        if (!cancelled) {
          setParticipants(data);
          setCriteria(Array.isArray(criteriaResponse.data?.data) ? criteriaResponse.data.data : []);
          setLoadError('');
        }
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.response ? getApiError(error) : error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const report = selectedParticipant?.laporan;
  const activeWeight = criteria.reduce((total, criterion) => total + Number(criterion.bobot || 0), 0);
  const validWeight = criteria.length > 0 && Math.round(activeWeight * 100) === 10000;
  const weightedTotal = useMemo(() => criteria.reduce((total, criterion) => {
    const score = scores[String(criterion.id)];
    return score === '' || score === undefined
      ? total
      : total + Number(score) * Number(criterion.bobot) / 100;
  }, 0), [criteria, scores]);
  const allScoresEntered = validWeight && criteria.every((criterion) => {
    const score = scores[String(criterion.id)];
    return score !== '' && score !== undefined && Number.isFinite(Number(score)) &&
      Number(score) >= 0 && Number(score) <= 100;
  });

  const openAssessment = (participant) => {
    setSelectedParticipant(participant);
    setScores(getInitialScores(participant.penilaian, criteria));
    setFormError('');
  };

  useEffect(() => {
    const reportId = location.state?.id_laporan;
    if (!reportId || loading) return undefined;

    const participant = participants.find((item) => (
      String(item.laporan?.id_laporan) === String(reportId)
      && String(item.user_id) === String(location.state?.id_peserta)
    ));
    const timeoutId = window.setTimeout(() => {
      if (participant && isReportReadyForAssessment(participant)) {
        setSelectedParticipant(participant);
        setScores(getInitialScores(participant.penilaian, criteria));
        setFormError('');
      } else {
        setLoadError('Laporan belum ditemukan atau belum disetujui untuk dinilai.');
      }
      navigate(location.pathname, { replace: true, state: null });
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [location.pathname, location.state, loading, participants, criteria, navigate]);

  const handleDownloadPdf = async (participant) => {
    setDownloadingUserId(participant.user_id);
    setDownloadError('');

    try {
      const evaluation = participant.penilaian;
      if (!hasCompletedAssessment(evaluation)) {
        throw new Error('Penilaian belum lengkap dan belum dapat diunduh.');
      }

      const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 18;
      const total = Number(evaluation.nilai_akhir);
      const campusLogo = await loadCampusLogoDataUrl();

      // Campus form header and page spacing follow the supplied paper form.
      doc.addImage(campusLogo, 'PNG', 20, 7, 23, 23);
      doc.setTextColor(35, 35, 35);
      doc.setDrawColor(45, 45, 45);
      doc.setLineWidth(0.35);
      doc.setFont('times', 'bold');
      doc.setFontSize(10);
      doc.text('SEKOLAH TINGGI TEKNOLOGI PAYAKUMBUH', pageWidth / 2, 12, { align: 'center' });
      doc.setFontSize(15);
      doc.text('PROGRAM STUDI INFORMATIKA', pageWidth / 2, 19, { align: 'center' });
      doc.setFontSize(8);
      doc.setFont('times', 'italic');
      doc.text('Jl. Khatib Sulaiman Sawah Padang Payakumbuh 26227', pageWidth / 2, 23, { align: 'center' });
      doc.text('Telp. 0752-796063  Fax. 0752-90063  E-mail: prodiinformatika.stt2@gmail.com', pageWidth / 2, 27, { align: 'center' });
      doc.setLineWidth(0.7);
      doc.line(margin, 30, pageWidth - margin, 30);
      doc.setLineWidth(0.3);
      doc.line(margin, 31.5, pageWidth - margin, 31.5);

      doc.setFontSize(13);
      doc.setFont('times', 'bold');
      doc.text('FORMULIR PENILAIAN PEMBIMBING LAPANGAN', pageWidth / 2, 40, { align: 'center' });
      doc.setFontSize(10);
      doc.setFont('times', 'normal');
      doc.text('Sebagai Pembimbing Lapangan Kerja Praktek dari mahasiswa yang tersebut dibawah ini:', margin, 50);
      doc.text(`Nama : ${participant.nama_peserta || '-'}`, margin + 22, 58);
      doc.text(`NPM  : ${participant.nim || '-'}`, margin + 22, 64);
      doc.text('setelah mengikuti pelaksanaan Kerja Praktek mahasiswa tersebut, memberikan NILAI :', margin, 71);

      // Match the compact three-column layout of the campus assessment form.
      const colWidths = [28, 122, 24];
      const tableLeft = margin;
      const tableRight = tableLeft + colWidths[0] + colWidths[1] + colWidths[2];
      let currentY = 75;
      const headerHeight = 11;

      doc.setDrawColor(45, 45, 45);
      doc.setLineWidth(0.25);
      doc.rect(tableLeft, currentY, tableRight - tableLeft, headerHeight);
      doc.line(tableLeft + colWidths[0], currentY, tableLeft + colWidths[0], currentY + headerHeight);
      doc.line(tableLeft + colWidths[0] + colWidths[1], currentY, tableLeft + colWidths[0] + colWidths[1], currentY + headerHeight);
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      doc.text(['ASPEK', 'PENILAIAN'], tableLeft + colWidths[0] / 2, currentY + 4, { align: 'center', lineHeightFactor: 1.05 });
      doc.text('DESKRIPSI ASPEK PENILAIAN', tableLeft + colWidths[0] + colWidths[1] / 2, currentY + 7, { align: 'center' });
      doc.text(['SKOR', '(0-100)'], tableLeft + colWidths[0] + colWidths[1] + colWidths[2] / 2, currentY + 4, { align: 'center', lineHeightFactor: 1.05 });
      currentY += headerHeight;

      const savedCriteria = getSavedCriteria(evaluation);
      let rawSum = 0;
      savedCriteria.forEach((criterion) => {
        const score = Number(criterion.nilai);
        rawSum += score;
        const { aspect, description } = splitAssessmentQuestion(criterion.pertanyaan || criterion.aspek || '-');
        const aspectLines = doc.splitTextToSize(aspect, colWidths[0] - 4);
        const descLines = doc.splitTextToSize(description || aspect, colWidths[1] - 4);
        const lineCount = Math.max(aspectLines.length, descLines.length, 1);
        const rowHeight = Math.max(12, lineCount * 4.1 + 3);

        doc.rect(tableLeft, currentY, tableRight - tableLeft, rowHeight);
        doc.line(tableLeft + colWidths[0], currentY, tableLeft + colWidths[0], currentY + rowHeight);
        doc.line(tableLeft + colWidths[0] + colWidths[1], currentY, tableLeft + colWidths[0] + colWidths[1], currentY + rowHeight);

        doc.setFont('times', 'bold');
        doc.setFontSize(8.5);
        doc.text(aspectLines, tableLeft + 1.5, currentY + 4.2);
        doc.setFont('times', 'normal');
        doc.text(descLines, tableLeft + colWidths[0] + 1.5, currentY + 4.2);
        doc.text(formatScore(score), tableLeft + colWidths[0] + colWidths[1] + colWidths[2] / 2, currentY + rowHeight / 2 + 1.5, { align: 'center' });

        currentY += rowHeight;
      });

      const summaryRowHeight = 8;
      doc.rect(tableLeft, currentY, tableRight - tableLeft, summaryRowHeight);
      doc.line(tableLeft + colWidths[0] + colWidths[1], currentY, tableLeft + colWidths[0] + colWidths[1], currentY + summaryRowHeight);
      doc.setFont('times', 'bold');
      doc.text('TOTAL', tableLeft + colWidths[0] + colWidths[1] - 3, currentY + 5.5, { align: 'right' });
      doc.text(formatScore(rawSum), tableLeft + colWidths[0] + colWidths[1] + colWidths[2] / 2, currentY + 5.5, { align: 'center' });
      currentY += summaryRowHeight;

      doc.rect(tableLeft, currentY, tableRight - tableLeft, summaryRowHeight);
      doc.line(tableLeft + colWidths[0] + colWidths[1], currentY, tableLeft + colWidths[0] + colWidths[1], currentY + summaryRowHeight);
      doc.text(`NILAI (Total/${savedCriteria.length || 5})`, tableLeft + colWidths[0] + colWidths[1] - 3, currentY + 5.5, { align: 'right' });
      doc.text(`${formatScore(total)} (${getLetterGrade(total)})`, tableLeft + colWidths[0] + colWidths[1] + colWidths[2] / 2, currentY + 5.5, { align: 'center' });
      currentY += summaryRowHeight + 6;

      // Keterangan Skor Nilai box
      doc.setFontSize(8.5);
      doc.rect(margin, currentY, 52, 27);
      doc.setFont('helvetica', 'bold');
      doc.text('Keterangan Skor Nilai', margin + 26, currentY + 4.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.text('A = 80 - 100', margin + 14, currentY + 9.5);
      doc.text('B = 66 - 79', margin + 14, currentY + 13.5);
      doc.text('C = 55 - 65', margin + 14, currentY + 17.5);
      doc.text('D = 45 - 54', margin + 14, currentY + 21.5);
      doc.text('E = < 45', margin + 14, currentY + 25.5);

      // Pembimbing Lapangan signature block
      const signY = currentY + 34;
      const year = new Date().getFullYear();
      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');
      doc.text('Pembimbing Lapangan', margin, signY);
      doc.setFont('helvetica', 'normal');
      doc.text(`Payakumbuh, ........................ ${year}`, tableRight - 60, signY);
      doc.text('Nama    : ..........................................', margin, signY + 8);
      doc.text('NIK/NIP : ..........................................', margin, signY + 14);
      doc.text('Jabatan : ..........................................', margin, signY + 20);
      doc.text('( .......................................... )', tableRight - 60, signY + 22);

      doc.save(`penilaian-akhir-${participant.user_id}.pdf`);
    } catch (error) {
      setDownloadError(error.message || 'PDF penilaian akhir gagal dibuat.');
    } finally {
      setDownloadingUserId(null);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!allScoresEntered) {
      setFormError(validWeight ? 'Isi seluruh nilai aspek dengan angka 0 sampai 100.' : 'Total bobot pertanyaan aktif harus tepat 100%.');
      return;
    }

    const saved = await onSubmit({
      id_peserta: selectedParticipant.user_id,
      id_laporan_magang: report?.id_laporan,
      rincian_nilai: scores,
    });
    if (!saved) return;

    try {
      setParticipants(await requestParticipants());
      setLoadError('');
    } catch (error) {
      setLoadError(error.response ? getApiError(error) : error.message);
    }
    setSelectedParticipant(null);
  };

  if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>Memuat daftar pemagang...</div>;

  return (
    <div>
      {!selectedParticipant ? (
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Tabel Penilaian</h1>
              <p className="page-description">
                Klik nama pemagang untuk membuka formulir penilaian, atau unduh PDF penilaian akhir.
              </p>
            </div>
            {isCurrentUserPembimbing() && (
              <Link to="/master-penilaian" className="btn-secondary" style={{ textDecoration: 'none' }}>
                Atur Master Penilaian
              </Link>
            )}
          </div>

          {loadError && <p className="report-error" role="alert">{loadError}</p>}
          {!validWeight && <p className="report-error" role="alert">
            {criteria.length === 0 ? 'Belum ada pertanyaan penilaian aktif.' : `Total bobot aktif saat ini ${activeWeight.toFixed(2)}%, harus tepat 100%.`}{' '}
            {isCurrentUserPembimbing() && <Link to="/master-penilaian">Atur Master Penilaian</Link>}
          </p>}
          <div className="table-card">
            <div className="table-card-header">
              Daftar Pemagang Aktif
            </div>
            <table className="custom-table">
              <thead>
                <tr>
                  <th style={{ width: '8%' }}>#</th>
                  <th style={{ width: '45%' }}>NAMA PEMAGANG</th>
                  <th style={{ width: '20%' }}>NILAI AKHIR</th>
                  <th style={{ width: '27%' }}>DOWNLOAD PENILAIAN</th>
                </tr>
              </thead>
              <tbody>
                {participants.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                      Belum ada pemagang aktif yang ditugaskan kepada Anda.
                    </td>
                  </tr>
                ) : participants.map((participant, index) => (
                    <tr key={participant.user_id}>
                      <td>{index + 1}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => openAssessment(participant)}
                          disabled={!isReportReadyForAssessment(participant)}
                          title={isReportReadyForAssessment(participant)
                            ? 'Buka penilaian laporan peserta'
                            : participant.laporan
                              ? 'Laporan berstatus revisi — tunggu perbaikan peserta'
                              : 'Peserta belum mengumpulkan laporan'}
                          style={{
                            padding: 0,
                            border: 0,
                            background: 'none',
                            color: isReportReadyForAssessment(participant) ? '#1d4ed8' : '#64748b',
                            fontWeight: 700,
                            cursor: isReportReadyForAssessment(participant) ? 'pointer' : 'not-allowed',
                            textAlign: 'left',
                          }}
                        >
                          {participant.nama_peserta}
                        </button>
                        <div className="cell-subtitle">{participant.asal_instansi || participant.email}</div>
                        {!isReportReadyForAssessment(participant) && (
                          <div style={{ fontSize: '11px', color: '#b45309', marginTop: '3px' }}>
                            {participant.laporan ? 'Menunggu perbaikan revisi' : 'Belum mengumpulkan laporan'}
                          </div>
                        )}
                      </td>
                      <td>
                        {(() => {
                          const finalScore = participant.penilaian?.nilai_akhir ?? participant.laporan?.nilai_laporan;
                          if (finalScore === null || finalScore === undefined || finalScore === '') return '—';
                          const numericScore = Number(finalScore);
                          const predicate = participant.penilaian?.poin_nilai
                            || participant.laporan?.poin_nilai
                            || (Number.isFinite(numericScore) ? getPredicate(numericScore) : '');
                          const formattedScore = Number.isFinite(numericScore) ? formatScore(numericScore) : finalScore;
                          return predicate ? `${formattedScore} (${predicate})` : formattedScore;
                        })()}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-action btn-action-detail"
                          onClick={() => handleDownloadPdf(participant)}
                          disabled={!hasCompletedAssessment(participant.penilaian) || downloadingUserId === participant.user_id}
                          title={hasCompletedAssessment(participant.penilaian)
                            ? 'Unduh PDF berdasarkan data penilaian'
                            : 'Penilaian akhir belum lengkap'}
                        >
                          {downloadingUserId === participant.user_id
                            ? 'Membuat PDF...'
                            : hasCompletedAssessment(participant.penilaian)
                              ? 'Download PDF'
                              : 'Belum dinilai'}
                        </button>
                      </td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
          {downloadError && <p className="report-error" role="alert">{downloadError}</p>}
        </>
      ) : (
        <>
          <div className="page-header">
            <div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSelectedParticipant(null)}
                style={{ marginBottom: '1rem' }}
              >
                Kembali ke daftar
              </button>
              <h1 className="page-title">Form Penilaian Akhir</h1>
              <p className="page-description">
                {selectedParticipant.nama_peserta}
                {report?.judul_laporan ? ` — ${report.judul_laporan}` : ' — Penilaian peserta'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            {formError && <p className="report-error" role="alert">{formError}</p>}
            {submitError && <p className="report-error" role="alert">{submitError}</p>}
            <div className="table-card">
              <div className="table-card-header">Form Penilaian Pemagang</div>
              <div style={{ overflowX: 'auto' }}>
                <table className="custom-table penilaian-form-table" style={{ minWidth: '760px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '52px' }}>NO</th>
                      <th>ASPEK YANG DINILAI</th>
                      <th style={{ width: '210px', minWidth: '210px' }}>NILAI (HURUF &amp; ANGKA)</th>
                      <th style={{ width: '95px', whiteSpace: 'nowrap' }}>BOBOT</th>
                      <th style={{ width: '120px', whiteSpace: 'nowrap' }}>NILAI AKHIR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {criteria.map((criterion, index) => {
                      const criterionKey = String(criterion.id);
                      const score = scores[criterionKey];
                      const hasScore = score !== '' && score !== undefined && Number.isFinite(Number(score));
                      const numericScore = hasScore ? Number(score) : null;
                      const rowLetter = hasScore && numericScore >= 0 && numericScore <= 100
                        ? getLetterGrade(numericScore)
                        : null;
                      const weightedScore = !hasScore
                        ? null
                        : Math.round(numericScore * Number(criterion.bobot)) / 100;
                      const { aspect, description } = splitAssessmentQuestion(criterion.pertanyaan);
                      return (
                        <tr key={criterion.id}>
                          <td>{index + 1}</td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{aspect}</div>
                            {description && (
                              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px', lineHeight: 1.45 }}>
                                {description}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', boxSizing: 'border-box' }}>
                              <select
                                aria-label={`Nilai huruf ${aspect} nomor ${index + 1}`}
                                className="form-control penilaian-grade-select"
                                value={rowLetter || ''}
                                onChange={(event) => {
                                  const selectedLetter = event.target.value;
                                  setScores((current) => ({
                                    ...current,
                                    [criterionKey]: selectedLetter ? LETTER_GRADE_SCORES[selectedLetter] : '',
                                  }));
                                }}
                                style={{
                                  boxSizing: 'border-box',
                                  padding: '8px 6px',
                                  fontSize: '14px',
                                  fontWeight: 700,
                                  color: rowLetter ? '#1d4ed8' : '#64748b',
                                  backgroundColor: rowLetter ? '#eff6ff' : '#ffffff',
                                }}
                              >
                                <option value="">Huruf</option>
                                <option value="A">A</option>
                                <option value="B">B</option>
                                <option value="C">C</option>
                                <option value="D">D</option>
                                <option value="E">E</option>
                              </select>
                              <input
                                aria-label={`Nilai ${criterion.pertanyaan} nomor ${index + 1}`}
                                type="number"
                                className="form-control penilaian-score-input"
                                min="0"
                                max="100"
                                step="0.01"
                                placeholder="0–100"
                                value={score}
                                onChange={(event) => setScores((current) => ({
                                  ...current,
                                  [criterionKey]: event.target.value,
                                }))}
                                style={{
                                  boxSizing: 'border-box',
                                  padding: '8px 10px',
                                  fontSize: '14px',
                                  fontWeight: 600,
                                  color: '#0f172a',
                                }}
                                required
                              />
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{Number(criterion.bobot)}%</td>
                          <td>{weightedScore === null ? '—' : formatScore(weightedScore)}</td>
                        </tr>
                      );
                    })}
                    <tr className="penilaian-total-row">
                      <th colSpan="3" style={{ textAlign: 'right' }}>Total nilai</th>
                      <th>{activeWeight.toFixed(2)}%</th>
                      <th>{allScoresEntered ? `${formatScore(weightedTotal)} (${getLetterGrade(weightedTotal)})` : '—'}</th>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <strong>
                    Predikat: {allScoresEntered ? getPredicate(weightedTotal) : 'Isi semua nilai terlebih dahulu'}
                  </strong>
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                    Keterangan Skor Nilai: A = 80–100 &nbsp;|&nbsp; B = 66–79 &nbsp;|&nbsp; C = 55–65 &nbsp;|&nbsp; D = 45–54 &nbsp;|&nbsp; E = &lt;45
                  </div>
                </div>
                <button type="submit" className="btn-primary" disabled={!allScoresEntered || isSaving}>
                  {isSaving ? 'Menyimpan...' : 'Simpan Penilaian'}
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
