import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowUpRight, CalendarDays, CalendarRange, ClipboardList, Download, FileSpreadsheet, FileText, Filter, Globe, MapPin, RefreshCw, Users, UserRoundCheck } from "lucide-react";
import { jsPDF } from "jspdf";
import api from "../../services/api";
import "./AdminDashboard.css";

const menuLinks = [
  ["Pendaftaran Magang", "/admin/pendaftaran"],
  ["Kelola Periode", "/admin/periode"],
  ["Kelola Pembimbing", "/admin/pembimbing"],
  ["Lokasi Absensi", "/admin/lokasi"],
  ["Akun Peserta", "/admin/akun-peserta"],
  ["Absensi Magang", "/riwayat"],
  ["Tugas Magang", "/tugas"],
  ["Laporan Magang", "/laporan"],
  ["Pengelolaan Landing Page", "/admin/landing-page"],
];

const listFrom = (response) => {
  const data = response?.data?.data ?? response?.data ?? [];
  return Array.isArray(data) ? data : [];
};
const toDate = (value) => value ? String(value).slice(0, 10) : "";
const recordDate = (item) => toDate(item.tanggal || item.created_at || item.tanggal_mulai || item.date);
const inRange = (item, start, end) => {
  const date = recordDate(item);
  return (!start || (date && date >= start)) && (!end || (date && date <= end));
};

const moneyDate = (date) => date ? new Date(`${date}T00:00:00`).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" }) : "Semua tanggal";
const statusOf = (item) => item.status || item.status_pendaftaran || "Belum ditentukan";
const participantName = (item) => item.user?.name || item.user?.nama || item.peserta?.name || item.nama || "-";

function filterByPeriod(item, selectedPeriod) {
  if (!selectedPeriod) return true;
  return String(item.periode_id || item.periode?.id || item.pendaftaran?.periode_id || "") === String(selectedPeriod);
}

export default function AdminDashboard() {
  const [data, setData] = useState({ registrations: [], periods: [], interns: [], attendance: [], tasks: [], supervisors: [], locations: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [exporting, setExporting] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.allSettled([
      api.get("/pendaftaran"), api.get("/periode"), api.get("/magang"), api.get("/absensi"), api.get("/tugas"), api.get("/admin/pembimbing"), api.get("/lokasi-absensi"),
    ]).then((results) => {
      if (!active) return;
      const names = ["pendaftaran", "periode", "peserta magang", "absensi", "tugas", "pembimbing", "lokasi absensi"];
      const failures = results.flatMap((result, index) => result.status === "rejected" ? [names[index]] : []);
      setData({
        registrations: results[0].status === "fulfilled" ? listFrom(results[0].value) : [],
        periods: results[1].status === "fulfilled" ? listFrom(results[1].value) : [],
        interns: results[2].status === "fulfilled" ? listFrom(results[2].value) : [],
        attendance: results[3].status === "fulfilled" ? listFrom(results[3].value) : [],
        tasks: results[4].status === "fulfilled" ? listFrom(results[4].value) : [],
        supervisors: results[5].status === "fulfilled" ? listFrom(results[5].value) : [],
        locations: results[6].status === "fulfilled" ? listFrom(results[6].value) : [],
      });
      setError(failures.length ? `Sebagian data belum dapat dimuat: ${failures.join(", ")}. Coba muat ulang.` : "");
      setLoading(false);
    });
    return () => { active = false; };
  }, [refreshKey]);

  const filtered = useMemo(() => ({
    registrations: data.registrations.filter((item) => filterByPeriod(item, periodId) && inRange(item, dateStart, dateEnd)),
    periods: data.periods.filter((item) => !periodId || String(item.id) === String(periodId)),
    interns: data.interns.filter((item) => filterByPeriod(item, periodId) && inRange(item, dateStart, dateEnd)),
    attendance: data.attendance.filter((item) => filterByPeriod(item, periodId) && inRange(item, dateStart, dateEnd)),
    tasks: data.tasks.filter((item) => filterByPeriod(item, periodId) && inRange(item, dateStart, dateEnd)),
    supervisors: data.supervisors,
    locations: data.locations,
  }), [data, periodId, dateStart, dateEnd]);

  const activeInterns = filtered.interns.filter((item) => String(statusOf(item)).toLowerCase().includes("aktif")).length ||
    filtered.registrations.filter((item) => String(statusOf(item)).toLowerCase() === "pemagang aktif").length;
  const pending = filtered.registrations.filter((item) => /menunggu|pending|diproses/i.test(statusOf(item))).length;
  const activePeriod = filtered.periods.find((item) => String(item.status || "").toLowerCase() === "aktif");
  const supervisorCount = filtered.supervisors.length || new Set(filtered.registrations.map((item) => item.pembimbing?.id || item.pembimbing_id).filter(Boolean)).size;
  const adminName = (() => { try { const user = JSON.parse(localStorage.getItem("user") || "{}"); return user.name || user.nama || "Administrator"; } catch { return "Administrator"; } })();
  const reportDate = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });

  const exportExcel = async () => {
    setExporting("excel");
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Portal Magang PAM TECHNO";
      workbook.created = new Date();
      const addSheet = (name, columns, rows) => {
        const sheet = workbook.addWorksheet(name);
        sheet.addRow(["CV. PUTRA ANUGRAH MANDIRI"]);
        sheet.addRow(["Jl. M. Yunus No. 06 Kalawi, Kel. Lubuk Lintah Padang"]);
        sheet.addRow(["REKAP ADMINISTRASI MAGANG"]);
        sheet.addRow([`Dicetak: ${reportDate} | Periode: ${periodId ? data.periods.find((p) => String(p.id) === String(periodId))?.nama_periode || "Terpilih" : "Semua periode"} | Rentang: ${moneyDate(dateStart)} - ${moneyDate(dateEnd)}`]);
        sheet.addRow([]);
        sheet.addRow(columns.map((column) => column.header));
        rows.forEach((row, index) => sheet.addRow(columns.map((column) => column.value(row, index))));
        [1, 2, 3, 4].forEach((n) => { sheet.mergeCells(n, 1, n, columns.length); sheet.getRow(n).font = { bold: n === 1 || n === 3, size: n === 1 ? 14 : 11, color: { argb: "FF064968" } }; });
        sheet.getRow(6).font = { bold: true, color: { argb: "FFFFFFFF" } };
        sheet.getRow(6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF064968" } };
        sheet.columns = columns.map((column) => ({ width: column.width || 22 }));
        sheet.views = [{ state: "frozen", ySplit: 6 }];
        sheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: columns.length } };
        return sheet;
      };
      addSheet("Ringkasan", [{ header: "Komponen", width: 32, value: (x) => x[0] }, { header: "Jumlah / Keterangan", width: 42, value: (x) => x[1] }], [
        ["Total pendaftaran", filtered.registrations.length], ["Menunggu tindak lanjut", pending], ["Peserta aktif", activeInterns],
        ["Pembimbing terdata", supervisorCount], ["Periode", filtered.periods.length], ["Periode aktif", activePeriod?.nama_periode || "-"],
        ["Catatan absensi", filtered.attendance.length], ["Tugas", filtered.tasks.length],
      ]);
      addSheet("Pendaftaran", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Nama peserta", width: 28, value: (x) => participantName(x) },
        { header: "NIM", width: 18, value: (x) => x.user?.nim || x.nim || "-" }, { header: "Asal instansi", width: 28, value: (x) => x.asal_instansi || "-" },
        { header: "Periode", width: 24, value: (x) => x.periode?.nama_periode || "-" }, { header: "Pembimbing", width: 24, value: (x) => x.pembimbing?.name || x.pembimbing?.nama || "-" },
        { header: "Status", width: 22, value: statusOf }, { header: "Tanggal daftar", width: 18, value: (x) => recordDate(x) },
      ], filtered.registrations);
      addSheet("Absensi", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Peserta", width: 28, value: (x) => participantName(x) },
        { header: "Tanggal", width: 18, value: (x) => recordDate(x) }, { header: "Status", width: 20, value: statusOf },
        { header: "Jam masuk", width: 16, value: (x) => x.jam_masuk || x.waktu_masuk || "-" }, { header: "Jam pulang", width: 16, value: (x) => x.jam_pulang || x.waktu_pulang || "-" },
      ], filtered.attendance);
      addSheet("Tugas", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Nama tugas", width: 34, value: (x) => x.judul || x.nama_tugas || x.nama || "-" },
        { header: "Periode", width: 24, value: (x) => x.periode?.nama_periode || "-" }, { header: "Dibuat", width: 18, value: (x) => recordDate(x) },
        { header: "Jumlah submisi", width: 18, value: (x) => x.submisi?.length ?? 0 },
      ], filtered.tasks);
      addSheet("Periode", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Nama periode", width: 28, value: (x) => x.nama_periode || x.nama || "-" },
        { header: "Mulai", width: 18, value: (x) => toDate(x.tanggal_mulai) }, { header: "Selesai", width: 18, value: (x) => toDate(x.tanggal_selesai) },
        { header: "Status", width: 18, value: (x) => x.status || "-" },
      ], filtered.periods);
      addSheet("Pembimbing", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Nama", width: 28, value: (x) => x.name || x.nama || "-" },
        { header: "Email", width: 32, value: (x) => x.email || "-" }, { header: "No. HP", width: 20, value: (x) => x.no_hp || x.telepon || "-" },
      ], filtered.supervisors);
      addSheet("Lokasi Absensi", [
        { header: "No", width: 8, value: (_, i) => i + 1 }, { header: "Nama lokasi", width: 30, value: (x) => x.nama_lokasi || x.nama || x.name || "-" },
        { header: "Alamat", width: 48, value: (x) => x.alamat || "-" }, { header: "Pembimbing", width: 28, value: (x) => x.pembimbing?.name || x.pembimbing?.nama || "-" },
      ], filtered.locations);
      const buffer = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a"); link.href = url; link.download = `rekap-admin-magang-${new Date().toISOString().slice(0, 10)}.xlsx`; link.click(); URL.revokeObjectURL(url);
    } catch (exportError) { setError(`Ekspor Excel gagal: ${exportError.message}`); }
    finally { setExporting(""); }
  };

  const exportPdf = () => {
    setExporting("pdf");
    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let y = 34;
      const addHeader = () => {
        doc.setTextColor(6, 73, 104); doc.setFont("helvetica", "bold"); doc.setFontSize(16);
        doc.text("CV. PUTRA ANUGRAH MANDIRI", 14, 14);
        doc.setFont("helvetica", "normal"); doc.setFontSize(8);
        doc.text("Jl. M. Yunus No. 06 Kalawi, Kel. Lubuk Lintah Padang", 14, 19);
        doc.text("+6285274828427 | +625274153595 | putra.anugrahmandiri2016@gmail.com | www.pam-techno.co.id", 14, 23);
        doc.setDrawColor(6, 73, 104); doc.setLineWidth(1); doc.line(14, 27, pageWidth - 14, 27);
        doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("REKAP ADMINISTRASI MAGANG", 14, 33);
        doc.setFont("helvetica", "normal"); doc.setFontSize(8);
        doc.text(`Dicetak ${reportDate} | Rentang ${moneyDate(dateStart)} - ${moneyDate(dateEnd)}`, 14, 38);
        y = 45;
      };
      addHeader();
      const ensureSpace = (height = 10) => { if (y + height > pageHeight - 15) { doc.addPage(); addHeader(); } };
      const section = (title, rows, cols) => {
        ensureSpace(18); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(6, 73, 104); doc.text(title, 14, y); y += 5;
        doc.setFillColor(6, 73, 104); doc.rect(14, y - 3.5, pageWidth - 28, 7, "F"); doc.setTextColor(255, 255, 255); doc.setFontSize(7);
        let x = 16; cols.forEach((col) => { doc.text(col.label, x, y + 1); x += col.width; }); y += 7;
        doc.setTextColor(25, 35, 50); doc.setFont("helvetica", "normal");
        rows.forEach((row, index) => {
          ensureSpace(7); if (index % 2 === 1) { doc.setFillColor(240, 245, 248); doc.rect(14, y - 4, pageWidth - 28, 6, "F"); }
          x = 16; cols.forEach((col) => { const text = String(col.value(row) ?? "-").replace(/\s+/g, " "); doc.text(doc.splitTextToSize(text, col.width - 3)[0] || "-", x, y); x += col.width; }); y += 6;
        });
        if (!rows.length) { doc.text("Tidak ada data pada filter ini.", 16, y); y += 7; }
        y += 5;
      };
      section("RINGKASAN", [
        ["Total pendaftaran", filtered.registrations.length], ["Menunggu tindak lanjut", pending], ["Peserta aktif", activeInterns],
        ["Pembimbing terdata", supervisorCount], ["Periode aktif", activePeriod?.nama_periode || "-"], ["Catatan absensi", filtered.attendance.length], ["Tugas", filtered.tasks.length],
      ], [{ label: "Komponen", width: 90, value: (r) => r[0] }, { label: "Jumlah / keterangan", width: 80, value: (r) => r[1] }]);
      section("PENDAFTARAN", filtered.registrations, [
        { label: "Nama", width: 48, value: participantName }, { label: "NIM", width: 30, value: (x) => x.user?.nim || x.nim || "-" },
        { label: "Instansi", width: 48, value: (x) => x.asal_instansi || "-" }, { label: "Periode", width: 40, value: (x) => x.periode?.nama_periode || "-" },
        { label: "Status", width: 40, value: statusOf }, { label: "Tanggal", width: 34, value: recordDate },
      ]);
      section("ABSENSI", filtered.attendance, [
        { label: "Peserta", width: 58, value: participantName }, { label: "Tanggal", width: 40, value: recordDate },
        { label: "Status", width: 45, value: statusOf }, { label: "Masuk", width: 35, value: (x) => x.jam_masuk || x.waktu_masuk || "-" }, { label: "Pulang", width: 35, value: (x) => x.jam_pulang || x.waktu_pulang || "-" },
      ]);
      section("TUGAS", filtered.tasks, [
        { label: "Nama tugas", width: 85, value: (x) => x.judul || x.nama_tugas || x.nama || "-" }, { label: "Periode", width: 55, value: (x) => x.periode?.nama_periode || "-" },
        { label: "Dibuat", width: 40, value: recordDate }, { label: "Submisi", width: 35, value: (x) => x.submisi?.length ?? 0 },
      ]);
      section("PERIODE", filtered.periods, [
        { label: "Nama periode", width: 75, value: (x) => x.nama_periode || x.nama || "-" }, { label: "Mulai", width: 45, value: (x) => toDate(x.tanggal_mulai) },
        { label: "Selesai", width: 45, value: (x) => toDate(x.tanggal_selesai) }, { label: "Status", width: 45, value: (x) => x.status || "-" },
      ]);
      section("PEMBIMBING", filtered.supervisors, [
        { label: "Nama", width: 65, value: (x) => x.name || x.nama || "-" }, { label: "Email", width: 75, value: (x) => x.email || "-" }, { label: "No. HP", width: 55, value: (x) => x.no_hp || x.telepon || "-" },
      ]);
      section("LOKASI ABSENSI", filtered.locations, [
        { label: "Nama lokasi", width: 65, value: (x) => x.nama_lokasi || x.nama || x.name || "-" }, { label: "Alamat", width: 100, value: (x) => x.alamat || "-" },
        { label: "Pembimbing", width: 65, value: (x) => x.pembimbing?.name || x.pembimbing?.nama || "-" },
      ]);
      const pages = doc.internal.getNumberOfPages();
      for (let page = 1; page <= pages; page += 1) { doc.setPage(page); doc.setFontSize(8); doc.setTextColor(90); doc.text(`Dokumen rekap admin | Halaman ${page} dari ${pages}`, pageWidth - 14, pageHeight - 7, { align: "right" }); }
      doc.save(`rekap-admin-magang-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (exportError) { setError(`Ekspor PDF gagal: ${exportError.message}`); }
    finally { setExporting(""); }
  };

  const cards = [
    { label: "Total Pendaftaran", value: filtered.registrations.length, icon: ClipboardList },
    { label: "Perlu Ditindaklanjuti", value: pending, icon: Activity },
    { label: "Peserta Aktif", value: activeInterns, icon: Users },
    { label: "Pembimbing", value: supervisorCount, icon: UserRoundCheck },
    { label: "Catatan Absensi", value: filtered.attendance.length, icon: CalendarDays },
    { label: "Tugas Magang", value: filtered.tasks.length, icon: FileText },
    { label: "Lokasi Absensi", value: filtered.locations.length, icon: CalendarDays },
  ];
  const quickLinkIcons = [ClipboardList, CalendarRange, UserRoundCheck, MapPin, Users, CalendarDays, FileText, Activity, Globe];
  const registrationStatuses = Object.entries(filtered.registrations.reduce((acc, item) => {
    const label = statusOf(item);
    acc[label] = (acc[label] || 0) + 1;
    return acc;
  }, {}));
  const maxStatusCount = Math.max(1, ...registrationStatuses.map(([, count]) => count));

  return (
    <section className="admin-overview">
      <header className="admin-overview-hero">
        <div className="admin-overview-hero-glow admin-overview-hero-glow--one" />
        <div className="admin-overview-hero-glow admin-overview-hero-glow--two" />
        <div className="admin-overview-hero-content">
          <div className="admin-overview-copy">
            <span className="admin-overview-eyebrow"><span /> PANEL ADMINISTRATOR</span>
            <h2>Dashboard Admin</h2>
            <p>Selamat datang, <strong>{adminName}</strong>. Pantau ringkasan kegiatan magang dari satu tempat.</p>
            <div className="admin-overview-date"><CalendarDays size={15} /> {reportDate}</div>
          </div>
          <div className="admin-overview-actions" aria-label="Aksi dashboard">
            <button className="admin-overview-button admin-overview-button--glass" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}>
              <RefreshCw size={16} className={loading ? "admin-spin" : ""} /> Muat ulang
            </button>
            <button className="admin-overview-button admin-overview-button--excel" onClick={exportExcel} disabled={loading || exporting !== ""}>
              <FileSpreadsheet size={16} /> {exporting === "excel" ? "Menyiapkan..." : "Ekspor Excel"}
            </button>
            <button className="admin-overview-button admin-overview-button--pdf" onClick={exportPdf} disabled={loading || exporting !== ""}>
              <Download size={16} /> {exporting === "pdf" ? "Menyiapkan..." : "Unduh PDF"}
            </button>
          </div>
        </div>
        <div className="admin-overview-hero-foot"><span><Activity size={14} /> Ringkasan operasional portal magang</span><span className="admin-overview-live"><i /> Data terhubung</span></div>
      </header>

      {error && <div className="admin-overview-alert" role="alert"><Activity size={17} /><span>{error}</span></div>}

      <section className="admin-overview-filter" aria-label="Filter data dashboard">
        <div className="admin-overview-filter-heading"><span className="admin-overview-filter-icon"><Filter size={17} /></span><div><strong>Filter data</strong><small>Sesuaikan ringkasan dengan periode dan tanggal</small></div></div>
        <div className="admin-overview-filter-controls">
          <label className="admin-overview-field"><span>Periode</span><select value={periodId} onChange={(event) => setPeriodId(event.target.value)}><option value="">Semua periode</option>{data.periods.map((period) => <option key={period.id} value={period.id}>{period.nama_periode || period.nama || `Periode ${period.id}`}</option>)}</select></label>
          <label className="admin-overview-field"><span>Dari tanggal</span><input type="date" value={dateStart} onChange={(event) => setDateStart(event.target.value)} /></label>
          <label className="admin-overview-field"><span>Sampai tanggal</span><input type="date" value={dateEnd} onChange={(event) => setDateEnd(event.target.value)} /></label>
          <button className="admin-overview-reset" onClick={() => { setPeriodId(""); setDateStart(""); setDateEnd(""); }}>Reset filter</button>
        </div>
        {activePeriod && <div className="admin-overview-active-period"><span /> Periode aktif: <strong>{activePeriod.nama_periode || activePeriod.nama}</strong></div>}
      </section>

      <div className="admin-overview-section-heading"><div><span className="admin-overview-section-kicker">SEKILAS</span><h3>Statistik utama</h3></div><p>Angka mengikuti filter yang dipilih</p></div>
      <div className="admin-overview-stat-grid">
        {cards.map(({ label, value, icon: Icon }, index) => (
          <article key={label} className={`admin-overview-stat admin-overview-stat--${index + 1}`}>
            <div className="admin-overview-stat-top"><span>{label}</span><span className="admin-overview-stat-icon"><Icon size={19} /></span></div>
            <strong className="admin-overview-stat-value">{loading ? <i className="admin-overview-skeleton" /> : value}</strong>
            <span className="admin-overview-stat-note">{index === 1 && value > 0 ? "Perlu perhatian admin" : "Data portal magang"}</span>
          </article>
        ))}
      </div>

      <div className="admin-overview-bottom-grid">
        <article className="admin-overview-panel">
          <div className="admin-overview-panel-heading"><span className="admin-overview-panel-icon admin-overview-panel-icon--violet"><ClipboardList size={18} /></span><div><h3>Ringkasan pendaftaran</h3><p>Status pengajuan pada filter aktif</p></div></div>
          {registrationStatuses.length ? <div className="admin-overview-status-list">{registrationStatuses.map(([label, count], index) => (
            <div className="admin-overview-status-row" key={label}>
              <div className="admin-overview-status-copy"><span className={`admin-overview-status-dot admin-overview-status-dot--${index % 4}`} /><span>{label}</span><strong>{count}</strong></div>
              <div className="admin-overview-status-track"><i style={{ width: `${Math.max(6, (count / maxStatusCount) * 100)}%` }} /></div>
            </div>
          ))}</div> : <div className="admin-overview-empty"><ClipboardList size={22} /><span>Belum ada pendaftaran pada filter ini.</span></div>}
        </article>

        <article className="admin-overview-panel admin-overview-menu-panel">
          <div className="admin-overview-panel-heading"><span className="admin-overview-panel-icon admin-overview-panel-icon--blue"><SparklesIcon /></span><div><h3>Menu utama</h3><p>Pintasan ke pengelolaan admin</p></div></div>
          <div className="admin-overview-quick-links">{menuLinks.map(([label, to], index) => {
            const Icon = quickLinkIcons[index] || ArrowUpRight;
            return <Link key={to} to={to} className="admin-overview-quick-link"><span className="admin-overview-quick-icon"><Icon size={16} /></span><span>{label}</span><ArrowUpRight className="admin-overview-quick-arrow" size={15} /></Link>;
          })}</div>
        </article>
      </div>
    </section>
  );
}

function SparklesIcon() {
  return <Activity size={18} />;
}