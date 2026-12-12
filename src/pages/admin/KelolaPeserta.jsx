import { useEffect, useMemo, useState } from "react";
import { FileText, RotateCcw, Search } from "lucide-react";
import { jsPDF } from "jspdf";
import api from "../../services/api";

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatPeriodYear(periode) {
  if (!periode) return "-";
  const startYear = periode.tanggal_mulai ? String(periode.tanggal_mulai).slice(0, 4) : "";
  const endYear = periode.tanggal_selesai ? String(periode.tanggal_selesai).slice(0, 4) : "";
  if (startYear && endYear && startYear !== endYear) return `${startYear} / ${endYear}`;
  return startYear || endYear || "-";
}

function formatPeriodLabel(periode) {
  if (!periode) return "-";
  const year = formatPeriodYear(periode);
  const name = periode.nama_periode || (
    periode.tanggal_mulai && periode.tanggal_selesai
      ? `${String(periode.tanggal_mulai).slice(0, 10)} s/d ${String(periode.tanggal_selesai).slice(0, 10)}`
      : ""
  );
  return name ? `${year} — ${name}` : year;
}

function resolveAutoStatus(item, todayIso) {
  const rawEndDate = item.periode?.tanggal_selesai || item.tanggal_selesai || "";
  const endDate = String(rawEndDate).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return endDate < todayIso ? "Alumni" : "Aktif";
  }
  return item.status === "Alumni" ? "Alumni" : "Aktif";
}

export default function KelolaPeserta() {
  const [participants, setParticipants] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);

  // Filter pencarian di bagian paling atas
  const [selectedSchool, setSelectedSchool] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      try {
        const [pendaftaranRes, periodeRes] = await Promise.all([
          api.get("/pendaftaran"),
          api.get("/periode"),
        ]);
        if (!active) return;

        const pendaftaranList = pendaftaranRes.data?.data ?? pendaftaranRes.data ?? [];
        const periodeList = periodeRes.data?.data ?? periodeRes.data ?? [];

        const managed = Array.isArray(pendaftaranList)
          ? pendaftaranList
              .filter((item) => item.status === "Pemagang Aktif" || item.status === "Alumni")
              .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
          : [];

        setParticipants(managed);
        setPeriods(Array.isArray(periodeList) ? periodeList : []);
        setError("");
      } catch (requestError) {
        if (!active) return;
        setError(requestError.response?.data?.message || "Gagal memuat data peserta magang.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadData();
    return () => {
      active = false;
    };
  }, []);

  const schoolOptions = useMemo(() => {
    const schools = participants
      .map((item) => String(item.asal_instansi || "").trim())
      .filter(Boolean);
    return [...new Set(schools)].sort((a, b) => a.localeCompare(b, "id"));
  }, [participants]);

  const periodOptions = useMemo(() => {
    const map = new Map();
    periods.forEach((periode) => {
      if (periode?.id) map.set(String(periode.id), periode);
    });
    participants.forEach((item) => {
      if (item.periode?.id && !map.has(String(item.periode.id))) {
        map.set(String(item.periode.id), item.periode);
      }
    });
    return [...map.values()].sort((a, b) => (
      String(b.tanggal_mulai || "").localeCompare(String(a.tanggal_mulai || ""))
    ));
  }, [periods, participants]);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participants.filter((item) => {
      const school = String(item.asal_instansi || "").trim();
      const periodId = String(item.periode_id || item.periode?.id || "");
      const name = String(item.user?.name || item.user?.nama || "").toLowerCase();
      const nim = String(item.user?.nim || "").toLowerCase();
      const supervisor = String(item.pembimbing?.name || item.pembimbing?.nama || "").toLowerCase();

      const matchSchool = !selectedSchool || school === selectedSchool;
      const matchPeriod = !selectedPeriod || periodId === selectedPeriod;
      const matchQuery = !q || name.includes(q) || nim.includes(q) || school.toLowerCase().includes(q) || supervisor.includes(q);
      return matchSchool && matchPeriod && matchQuery;
    });
  }, [participants, selectedSchool, selectedPeriod, searchQuery]);

  const activeCount = filteredParticipants.filter((item) => resolveAutoStatus(item, todayIso) === "Aktif").length;
  const alumniCount = filteredParticipants.filter((item) => resolveAutoStatus(item, todayIso) === "Alumni").length;

  const handleExportPdf = () => {
    setExportingPdf(true);
    setError("");
    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;
      const reportDate = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
      const selectedPeriodObj = periodOptions.find((p) => String(p.id) === selectedPeriod);
      const filterInfo = [
        `Asal Sekolah: ${selectedSchool || "Semua"}`,
        `Periode: ${selectedPeriodObj ? formatPeriodLabel(selectedPeriodObj) : "Semua"}`,
        searchQuery.trim() ? `Pencarian: ${searchQuery.trim()}` : null,
      ].filter(Boolean).join("  |  ");

      const columns = [
        { label: "No", width: 12, value: (_, i) => String(i + 1) },
        { label: "Nama Peserta", width: 52, value: (item) => item.user?.name || item.user?.nama || "Peserta Magang" },
        { label: "NPM / NIM", width: 34, value: (item) => item.user?.nim || "-" },
        { label: "Asal Sekolah", width: 56, value: (item) => item.asal_instansi || "-" },
        { label: "Tahun Periode Magang", width: 52, value: (item) => formatPeriodLabel(item.periode) },
        { label: "Pembimbing", width: 41, value: (item) => item.pembimbing?.name || item.pembimbing?.nama || "-" },
        { label: "Status", width: 22, value: (item) => resolveAutoStatus(item, todayIso) },
      ];

      let y = 44;
      const drawPageHeader = () => {
        doc.setTextColor(6, 73, 104);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.text("CV. PUTRA ANUGRAH MANDIRI (PAM-TECHNO)", margin, 14);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text("Jl. M. Yunus No. 06 Kalawi, Kel. Lubuk Lintah Padang | putra.anugrahmandiri2016@gmail.com | www.pam-techno.co.id", margin, 19);
        doc.setDrawColor(6, 73, 104);
        doc.setLineWidth(0.9);
        doc.line(margin, 23, pageWidth - margin, 23);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(11.5);
        doc.text("REKAP LAPORAN PESERTA MAGANG", margin, 30);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`Dicetak: ${reportDate}  |  Total: ${filteredParticipants.length} (Aktif: ${activeCount}, Alumni: ${alumniCount})`, margin, 35.5);
        doc.text(doc.splitTextToSize(filterInfo, pageWidth - margin * 2), margin, 40);

        let headerY = 46;
        doc.setFillColor(6, 73, 104);
        doc.rect(margin, headerY, pageWidth - margin * 2, 8, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        let x = margin + 2;
        columns.forEach((col) => {
          doc.text(col.label, x, headerY + 5.2);
          x += col.width;
        });
        y = headerY + 8;
      };

      drawPageHeader();

      if (filteredParticipants.length === 0) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text("Tidak ada data peserta magang yang sesuai dengan filter.", margin + 2, y + 8);
      } else {
        filteredParticipants.forEach((item, index) => {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          const wrappedCells = columns.map((col) => (
            doc.splitTextToSize(String(col.value(item, index) ?? "-"), col.width - 4)
          ));
          const rowHeight = Math.max(7.5, ...wrappedCells.map((lines) => lines.length * 4 + 3));

          if (y + rowHeight > pageHeight - 16) {
            doc.addPage();
            drawPageHeader();
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
          }

          if (index % 2 === 1) {
            doc.setFillColor(248, 250, 252);
            doc.rect(margin, y, pageWidth - margin * 2, rowHeight, "F");
          }

          let x = margin;
          wrappedCells.forEach((lines, colIndex) => {
            doc.setDrawColor(226, 232, 240);
            doc.rect(x, y, columns[colIndex].width, rowHeight);
            doc.setTextColor(30, 41, 59);
            doc.text(lines, x + 2, y + 4.8);
            x += columns[colIndex].width;
          });
          y += rowHeight;
        });
      }

      const totalPages = doc.internal.getNumberOfPages();
      for (let page = 1; page <= totalPages; page += 1) {
        doc.setPage(page);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Rekap Peserta Magang PAM-TECHNO | Halaman ${page} dari ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: "right" });
      }

      doc.save(`rekap-peserta-magang-${todayIso}.pdf`);
    } catch (exportError) {
      setError(`Gagal membuat rekap laporan PDF: ${exportError.message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "20px" }}>
        <div>
          <h2 style={{ margin: 0, color: "#0f172a", fontSize: "20px" }}>Kelola Peserta Magang</h2>
          <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: "14px" }}>
            Daftar peserta magang dengan status otomatis (Aktif / Alumni) sesuai jadwal periode magang.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ padding: "6px 12px", borderRadius: "999px", fontSize: "12.5px", fontWeight: 600, background: "#dcfce7", color: "#166534" }}>
            Aktif: {activeCount}
          </span>
          <span style={{ padding: "6px 12px", borderRadius: "999px", fontSize: "12.5px", fontWeight: 600, background: "#e0e7ff", color: "#3730a3" }}>
            Alumni: {alumniCount}
          </span>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={loading || exportingPdf}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              borderRadius: "8px",
              border: "none",
              background: "#4f46e5",
              color: "#ffffff",
              fontSize: "13px",
              fontWeight: 600,
              cursor: loading || exportingPdf ? "wait" : "pointer",
              opacity: loading || exportingPdf ? 0.7 : 1,
            }}
          >
            <FileText size={15} />
            {exportingPdf ? "Menyiapkan PDF..." : "Rekap Laporan PDF"}
          </button>
        </div>
      </div>

      {/* Filter Asal Sekolah & Periode Magang di paling atas */}
      <div
        style={{
          background: "#f8fafc",
          padding: "16px 20px",
          borderRadius: "12px",
          marginBottom: "20px",
          border: "1px solid #e2e8f0",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "12px",
          alignItems: "end",
        }}
      >
        <div>
          <label htmlFor="filter-asal-sekolah" style={{ display: "block", marginBottom: "6px", fontSize: "13px", fontWeight: 600, color: "#334155" }}>
            Asal Sekolah / Kampus
          </label>
          <select
            id="filter-asal-sekolah"
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: "#fff",
              color: "#334155",
              fontSize: "14px",
              outline: "none",
            }}
          >
            <option value="">Semua Asal Sekolah / Kampus</option>
            {schoolOptions.map((school) => (
              <option key={school} value={school}>{school}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-periode-magang" style={{ display: "block", marginBottom: "6px", fontSize: "13px", fontWeight: 600, color: "#334155" }}>
            Periode Magang
          </label>
          <select
            id="filter-periode-magang"
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: "#fff",
              color: "#334155",
              fontSize: "14px",
              outline: "none",
            }}
          >
            <option value="">Semua Periode Magang</option>
            {periodOptions.map((periode) => (
              <option key={periode.id} value={String(periode.id)}>
                {formatPeriodLabel(periode)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-cari-peserta" style={{ display: "block", marginBottom: "6px", fontSize: "13px", fontWeight: 600, color: "#334155" }}>
            Cari Nama / NPM / Pembimbing
          </label>
          <div style={{ position: "relative" }}>
            <Search size={16} style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input
              id="filter-cari-peserta"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik nama, NPM/NIM, atau pembimbing..."
              style={{
                width: "100%",
                padding: "10px 12px 10px 34px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#334155",
                fontSize: "14px",
                boxSizing: "border-box",
                outline: "none",
              }}
            />
          </div>
        </div>

        {(selectedSchool || selectedPeriod || searchQuery) && (
          <div>
            <button
              type="button"
              onClick={() => {
                setSelectedSchool("");
                setSelectedPeriod("");
                setSearchQuery("");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#475569",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <RotateCcw size={14} /> Reset Filter
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: "12px 16px", borderRadius: "10px", marginBottom: "16px", fontSize: "13.5px" }}>
          {error}
        </div>
      )}

      <div style={{ border: "1px solid #e2e8f0", borderRadius: "12px", overflow: "hidden", background: "#fff" }}>
        <div style={{ padding: "15px 20px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 600, color: "#0f172a" }}>
            Daftar Peserta Magang ({filteredParticipants.length} Data)
          </h3>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", minWidth: "880px" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", width: "52px" }}>No</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Nama Peserta</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>NPM / NIM</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Asal Sekolah</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Tahun Periode Magang</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Pembimbing</th>
                <th style={{ padding: "14px 16px", fontSize: "12px", fontWeight: 600, color: "#64748b", textTransform: "uppercase", width: "130px" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: "32px", color: "#64748b", fontSize: "14px" }}>
                    Memuat data peserta magang...
                  </td>
                </tr>
              ) : filteredParticipants.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: "32px", color: "#64748b", fontSize: "14px" }}>
                    {participants.length === 0
                      ? "Belum ada peserta berstatus Aktif atau Alumni."
                      : "Tidak ada peserta yang sesuai dengan pilihan asal sekolah atau periode magang."}
                  </td>
                </tr>
              ) : (
                filteredParticipants.map((item, index) => {
                  const statusLabel = resolveAutoStatus(item, todayIso);
                  const isAlumni = statusLabel === "Alumni";
                  return (
                    <tr key={item.id} style={{ borderBottom: index === filteredParticipants.length - 1 ? "none" : "1px solid #e2e8f0" }}>
                      <td style={{ padding: "14px 16px", fontSize: "13.5px", color: "#475569" }}>{index + 1}</td>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ fontSize: "14px", fontWeight: 600, color: "#0f172a" }}>
                          {item.user?.name || item.user?.nama || "Peserta Magang"}
                        </div>
                        {item.user?.email && (
                          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>{item.user.email}</div>
                        )}
                      </td>
                      <td style={{ padding: "14px 16px", fontSize: "13.5px", color: "#334155", fontWeight: 500 }}>
                        {item.user?.nim || "-"}
                      </td>
                      <td style={{ padding: "14px 16px", fontSize: "13.5px", color: "#334155" }}>
                        {item.asal_instansi || "-"}
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ fontSize: "13.5px", fontWeight: 600, color: "#1e293b" }}>
                          {formatPeriodYear(item.periode)}
                        </div>
                        {item.periode?.nama_periode && (
                          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                            {item.periode.nama_periode}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "14px 16px", fontSize: "13.5px", color: "#334155" }}>
                        {item.pembimbing?.name || item.pembimbing?.nama || "-"}
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "5px 12px",
                            borderRadius: "999px",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            background: isAlumni ? "#e0e7ff" : "#dcfce7",
                            color: isAlumni ? "#3730a3" : "#166534",
                          }}
                        >
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
