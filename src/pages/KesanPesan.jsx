import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    ArrowUpRight,
    Award,
    Building2,
    Calendar,
    CheckCircle2,
    GraduationCap,
    Heart,
    Lock,
    MessageCircle,
    MessageSquareHeart,
    Send,
} from "lucide-react";
import Sidebar from "../components/Sidebar";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "./ParticipantDashboard.css";

function getErrorMessage(error, fallback) {
    const validationErrors = error.response?.data?.errors;
    if (validationErrors) {
        return Object.values(validationErrors).flat().join(" ");
    }
    return error.response?.data?.message || fallback;
}

export default function KesanPesan() {
    const [loading, setLoading] = useState(true);
    const [eligible, setEligible] = useState(false);
    const [accessMessage, setAccessMessage] = useState("");
    const [profile, setProfile] = useState(null);
    const [savedEntry, setSavedEntry] = useState(null);

    const [asalInstansi, setAsalInstansi] = useState("");
    const [jurusan, setJurusan] = useState("");
    const [periodeMagang, setPeriodeMagang] = useState("");
    const [kesan, setKesan] = useState("");
    const [pesan, setPesan] = useState("");

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    useEffect(() => {
        let cancelled = false;

        const loadKesanPesan = async () => {
            setLoading(true);
            setError("");
            try {
                const response = await api.get("/kesan-pesan");
                if (cancelled) return;

                const payload = response.data || {};
                const prof = payload.profile || {};
                const existing = payload.data || null;

                setEligible(Boolean(payload.eligible));
                setProfile(prof);
                setSavedEntry(existing);
                setAsalInstansi(existing?.asal_instansi || prof.asal_instansi || "");
                setJurusan(existing?.jurusan || prof.jurusan || "");
                setPeriodeMagang(existing?.periode_magang || prof.periode_magang || "");
                setKesan(existing?.kesan || "");
                setPesan(existing?.pesan || "");
            } catch (requestError) {
                if (cancelled) return;
                if (requestError.response?.status === 403) {
                    setEligible(false);
                    setAccessMessage(
                        requestError.response?.data?.message
                        || "Menu Kesan & Pesan hanya tersedia setelah Anda menyelesaikan masa magang."
                    );
                } else {
                    setError(getErrorMessage(requestError, "Gagal memuat halaman Kesan & Pesan."));
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        void loadKesanPesan();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!kesan.trim() || kesan.trim().length < 5) {
            setError("Kesan selama magang wajib diisi minimal 5 karakter.");
            return;
        }
        if (!pesan.trim() || pesan.trim().length < 5) {
            setError("Pesan dan saran wajib diisi minimal 5 karakter.");
            return;
        }

        setSaving(true);
        setError("");
        setNotice("");

        try {
            const response = await api.post("/kesan-pesan", {
                kesan: kesan.trim(),
                pesan: pesan.trim(),
                asal_instansi: asalInstansi.trim(),
                jurusan: jurusan.trim(),
                periode_magang: periodeMagang.trim(),
            });

            const updated = response.data?.data || null;
            setSavedEntry(updated);
            if (updated) {
                setAsalInstansi(updated.asal_instansi || asalInstansi);
                setJurusan(updated.jurusan || jurusan);
                setPeriodeMagang(updated.periode_magang || periodeMagang);
                setKesan(updated.kesan ?? kesan.trim());
                setPesan(updated.pesan ?? pesan.trim());
            }
            setNotice(response.data?.message || "Kesan dan pesan berhasil disimpan.");
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Gagal menyimpan kesan dan pesan."));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="layout participant-panel">
            <Sidebar />
            <div className="content">
                <Navbar />
                <main className="main participant-dashboard">
                    <div className="ulasan-topbar" style={{ marginBottom: "18px" }}>
                        <Link to="/dashboard" className="ulasan-back-btn">
                            <ArrowLeft size={15} />
                            <span>Kembali ke Dashboard</span>
                        </Link>
                        <span className="ulasan-badge-pill">
                            <MessageSquareHeart size={14} />
                            <span>Kesan &amp; Pesan Alumni Magang</span>
                        </span>
                    </div>

                    {loading ? (
                        <div
                            style={{
                                background: "#ffffff",
                                borderRadius: "18px",
                                border: "1px solid #e2e8f0",
                                padding: "48px 24px",
                                textAlign: "center",
                                color: "#64748b",
                                fontWeight: 600,
                            }}
                        >
                            Memuat halaman Kesan &amp; Pesan...
                        </div>
                    ) : !eligible ? (
                        <section
                            style={{
                                background: "#ffffff",
                                borderRadius: "20px",
                                border: "1px solid #e2e8f0",
                                padding: "42px 28px",
                                textAlign: "center",
                                boxShadow: "0 10px 30px rgba(15, 23, 42, 0.05)",
                                maxWidth: "640px",
                                margin: "24px auto",
                            }}
                        >
                            <div
                                style={{
                                    width: "60px",
                                    height: "60px",
                                    borderRadius: "16px",
                                    background: "#eef2ff",
                                    color: "#4f46e5",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginBottom: "16px",
                                }}
                            >
                                <Lock size={28} />
                            </div>
                            <h2 style={{ margin: "0 0 10px", fontSize: "21px", fontWeight: 800, color: "#0f172a" }}>
                                Menu Kesan &amp; Pesan Belum Tersedia
                            </h2>
                            <p style={{ margin: "0 0 22px", fontSize: "14px", color: "#475569", lineHeight: 1.6 }}>
                                {accessMessage || "Menu ini hanya terbuka setelah Anda menyelesaikan seluruh periode magang dan berstatus Alumni."}
                            </p>
                            <Link
                                to="/dashboard"
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    padding: "10px 20px",
                                    borderRadius: "10px",
                                    background: "#4f46e5",
                                    color: "#ffffff",
                                    fontWeight: 700,
                                    fontSize: "13.5px",
                                    textDecoration: "none",
                                }}
                            >
                                <ArrowLeft size={15} />
                                <span>Kembali ke Dashboard</span>
                            </Link>
                        </section>
                    ) : (
                        <>
                            {/* Hero Header */}
                            <section
                                className="pd-hero-card"
                                style={{ marginBottom: "24px", padding: "26px 30px" }}
                            >
                                <div className="pd-hero-halo" aria-hidden="true" />
                                <div
                                    style={{
                                        position: "relative",
                                        zIndex: 1,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: "20px",
                                        flexWrap: "wrap",
                                    }}
                                >
                                    <div style={{ flex: "1 1 420px", minWidth: 0 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "10px" }}>
                                            <span
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: "6px",
                                                    padding: "4px 12px",
                                                    borderRadius: "999px",
                                                    background: "rgba(99, 102, 241, 0.25)",
                                                    border: "1px solid rgba(165, 180, 252, 0.4)",
                                                    color: "#e0e7ff",
                                                    fontSize: "11.5px",
                                                    fontWeight: 700,
                                                }}
                                            >
                                                <Award size={13} /> Status: {profile?.status || "Alumni"}
                                            </span>
                                            {savedEntry && (
                                                <span
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: "5px",
                                                        padding: "4px 12px",
                                                        borderRadius: "999px",
                                                        background: "rgba(34, 197, 94, 0.18)",
                                                        border: "1px solid rgba(74, 222, 128, 0.35)",
                                                        color: "#86efac",
                                                        fontSize: "11.5px",
                                                        fontWeight: 700,
                                                    }}
                                                >
                                                    <CheckCircle2 size={13} /> Sudah Terisi
                                                </span>
                                            )}
                                        </div>
                                        <h1 style={{ margin: "0 0 6px", fontSize: "24px", fontWeight: 800, color: "#ffffff" }}>
                                            Kesan &amp; Pesan Alumni Magang
                                        </h1>
                                        <p style={{ margin: "0 0 14px", fontSize: "13.5px", color: "#cbd5e1", lineHeight: 1.55 }}>
                                            Terima kasih telah menyelesaikan program magang, <strong>{profile?.nama}</strong>. Bagikan kesan dan pesan Anda selama magang agar tampil pada Direktori Alumni di halaman utama.
                                        </p>
                                        <div className="pd-meta-chips">
                                            <span className="pd-chip">
                                                <Building2 size={13} /> {asalInstansi || "Instansi"}
                                            </span>
                                            {jurusan && (
                                                <span className="pd-chip">
                                                    <GraduationCap size={13} /> {jurusan}
                                                </span>
                                            )}
                                            <span className="pd-chip">
                                                <Calendar size={13} /> {periodeMagang || "-"}
                                            </span>
                                        </div>
                                    </div>
                                    <Link
                                        to="/"
                                        className="pd-hero-landing-btn"
                                        style={{ width: "auto", flexShrink: 0 }}
                                    >
                                        <div className="pd-hero-landing-btn-body">
                                            <span className="pd-hero-landing-btn-label">Direktori Alumni</span>
                                            <span className="pd-hero-landing-btn-title">Lihat Halaman Utama</span>
                                        </div>
                                        <ArrowUpRight size={16} className="pd-hero-landing-btn-arrow" />
                                    </Link>
                                </div>
                            </section>

                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                                    gap: "22px",
                                    alignItems: "start",
                                }}
                            >
                                {/* Form Card */}
                                <section
                                    style={{
                                        background: "#ffffff",
                                        borderRadius: "18px",
                                        border: "1px solid #e2e8f0",
                                        padding: "24px",
                                        boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
                                    }}
                                >
                                    <h2 style={{ margin: "0 0 6px", fontSize: "17px", fontWeight: 800, color: "#0f172a" }}>
                                        {savedEntry ? "Perbarui Kesan & Pesan Anda" : "Tulis Kesan & Pesan Anda"}
                                    </h2>
                                    <p style={{ margin: "0 0 18px", fontSize: "13px", color: "#64748b" }}>
                                        Ceritakan pengalaman belajar, lingkungan kerja, dan saran membangun untuk peserta berikutnya.
                                    </p>

                                    {error && (
                                        <div
                                            role="alert"
                                            style={{
                                                marginBottom: "14px",
                                                padding: "10px 14px",
                                                borderRadius: "10px",
                                                background: "#fef2f2",
                                                border: "1px solid #fecaca",
                                                color: "#b91c1c",
                                                fontSize: "13px",
                                                fontWeight: 600,
                                            }}
                                        >
                                            {error}
                                        </div>
                                    )}

                                    {notice && (
                                        <div
                                            role="status"
                                            style={{
                                                marginBottom: "14px",
                                                padding: "10px 14px",
                                                borderRadius: "10px",
                                                background: "#f0fdf4",
                                                border: "1px solid #bbf7d0",
                                                color: "#15803d",
                                                fontSize: "13px",
                                                fontWeight: 600,
                                            }}
                                        >
                                            {notice}
                                        </div>
                                    )}

                                    <form onSubmit={handleSubmit} style={{ display: "grid", gap: "15px" }}>
                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "5px" }}>
                                                    Asal Sekolah / Kampus
                                                </label>
                                                <input
                                                    type="text"
                                                    maxLength={255}
                                                    value={asalInstansi}
                                                    onChange={(e) => setAsalInstansi(e.target.value)}
                                                    placeholder="Contoh: STT Payakumbuh"
                                                    style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                                                />
                                            </div>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "5px" }}>
                                                    Jurusan / Program Studi
                                                </label>
                                                <input
                                                    type="text"
                                                    maxLength={255}
                                                    value={jurusan}
                                                    onChange={(e) => setJurusan(e.target.value)}
                                                    placeholder="Contoh: Teknik Informatika"
                                                    style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "5px" }}>
                                                Periode Magang
                                            </label>
                                            <input
                                                type="text"
                                                maxLength={255}
                                                value={periodeMagang}
                                                onChange={(e) => setPeriodeMagang(e.target.value)}
                                                placeholder="Contoh: Periode 2026"
                                                style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                                            />
                                        </div>

                                        <div>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "5px" }}>
                                                <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                                    Kesan Selama Magang <span style={{ color: "#ef4444" }}>*</span>
                                                </label>
                                                <span style={{ fontSize: "11px", color: "#94a3b8" }}>{kesan.length}/2000</span>
                                            </div>
                                            <textarea
                                                required
                                                minLength={5}
                                                maxLength={2000}
                                                rows={4}
                                                value={kesan}
                                                onChange={(e) => setKesan(e.target.value)}
                                                placeholder="Tuliskan kesan Anda selama dibimbing dan melaksanakan kegiatan magang..."
                                                style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box", resize: "vertical" }}
                                            />
                                        </div>

                                        <div>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "5px" }}>
                                                <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                                    Pesan &amp; Saran <span style={{ color: "#ef4444" }}>*</span>
                                                </label>
                                                <span style={{ fontSize: "11px", color: "#94a3b8" }}>{pesan.length}/2000</span>
                                            </div>
                                            <textarea
                                                required
                                                minLength={5}
                                                maxLength={2000}
                                                rows={4}
                                                value={pesan}
                                                onChange={(e) => setPesan(e.target.value)}
                                                placeholder="Tuliskan pesan, harapan, atau saran untuk instansi maupun calon peserta magang..."
                                                style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box", resize: "vertical" }}
                                            />
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={saving}
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                gap: "8px",
                                                padding: "12px 18px",
                                                borderRadius: "10px",
                                                border: "none",
                                                background: "linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)",
                                                color: "#ffffff",
                                                fontSize: "14px",
                                                fontWeight: 700,
                                                cursor: saving ? "not-allowed" : "pointer",
                                                opacity: saving ? 0.7 : 1,
                                            }}
                                        >
                                            <Send size={16} />
                                            <span>{saving ? "Menyimpan..." : savedEntry ? "Perbarui Kesan & Pesan" : "Kirim Kesan & Pesan"}</span>
                                        </button>
                                    </form>
                                </section>

                                {/* Live Preview Card */}
                                <section
                                    style={{
                                        background: "#ffffff",
                                        borderRadius: "18px",
                                        border: "1px solid #e2e8f0",
                                        padding: "24px",
                                        boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
                                    }}
                                >
                                    <span
                                        style={{
                                            display: "inline-block",
                                            fontSize: "11px",
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.5px",
                                            color: "#6366f1",
                                            marginBottom: "6px",
                                        }}
                                    >
                                        Pratinjau Tampilan Direktori Alumni
                                    </span>
                                    <h3 style={{ margin: "0 0 16px", fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                                        {profile?.nama || "Peserta Alumni"}
                                    </h3>
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "16px", fontSize: "12px", color: "#475569" }}>
                                        <span style={{ background: "#f1f5f9", padding: "4px 10px", borderRadius: "6px" }}>
                                            {asalInstansi || "Instansi"}
                                        </span>
                                        {jurusan && (
                                            <span style={{ background: "#f1f5f9", padding: "4px 10px", borderRadius: "6px" }}>
                                                {jurusan}
                                            </span>
                                        )}
                                        <span style={{ background: "#eef2ff", color: "#4338ca", padding: "4px 10px", borderRadius: "6px", fontWeight: 600 }}>
                                            {periodeMagang || "Periode Magang"}
                                        </span>
                                    </div>

                                    <div style={{ display: "grid", gap: "12px" }}>
                                        <div
                                            style={{
                                                background: "#fff1f2",
                                                border: "1px solid #fecdd3",
                                                borderRadius: "12px",
                                                padding: "14px",
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px", color: "#e11d48", fontSize: "12px", fontWeight: 700 }}>
                                                <Heart size={14} />
                                                <span>Kesan</span>
                                            </div>
                                            <p style={{ margin: 0, fontSize: "13.5px", color: "#334155", lineHeight: 1.55, whiteSpace: "pre-line" }}>
                                                {kesan.trim() || "Kesan Anda selama melaksanakan magang akan tampil di sini."}
                                            </p>
                                        </div>

                                        <div
                                            style={{
                                                background: "#eff6ff",
                                                border: "1px solid #bfdbfe",
                                                borderRadius: "12px",
                                                padding: "14px",
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px", color: "#2563eb", fontSize: "12px", fontWeight: 700 }}>
                                                <MessageCircle size={14} />
                                                <span>Pesan</span>
                                            </div>
                                            <p style={{ margin: 0, fontSize: "13.5px", color: "#334155", lineHeight: 1.55, whiteSpace: "pre-line" }}>
                                                {pesan.trim() || "Pesan dan saran Anda untuk instansi dan peserta berikutnya akan tampil di sini."}
                                            </p>
                                        </div>
                                    </div>
                                </section>
                            </div>
                        </>
                    )}
                </main>
            </div>
        </div>
    );
}
