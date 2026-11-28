import React, { useState } from "react";
import { Search, Calculator, CheckCircle2, AlertCircle, Clock, FileCheck2 } from "lucide-react";
import { API_URL } from "../config";
import { t } from "../i18n";

interface StatusAndFeeToolsProps {
  language: string;
  currentSessionId: string;
  currentSubmissionId?: string;
}

const FEE_RATES: Record<string, { base: number; urgent: number; label: string }> = {
  birth_certificate: { base: 100, urgent: 100, label: "Birth Certificate Copy (Form B 63)" },
  marriage_certificate: { base: 100, urgent: 100, label: "Marriage Certificate Copy (Form M 24)" },
  passport_application: { base: 3500, urgent: 15000, label: "Sri Lankan Passport" },
  driving_licence: { base: 1470, urgent: 2500, label: "Driving Licence (DMT)" },
  grama_niladhari_certificate: { base: 50, urgent: 50, label: "Grama Niladhari Certificate" }
};

export const StatusAndFeeTools: React.FC<StatusAndFeeToolsProps> = ({
  language,
  currentSessionId,
  currentSubmissionId
}) => {
  const [refInput, setRefInput] = useState(currentSubmissionId || currentSessionId);
  const [trackResult, setTrackResult] = useState<any>(null);
  const [tracking, setTracking] = useState(false);

  const [selectedSvc, setSelectedSvc] = useState("birth_certificate");
  const [copies, setCopies] = useState(1);
  const [isUrgent, setIsUrgent] = useState(false);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refInput.trim()) return;
    setTracking(true);
    try {
      const res = await fetch(`${API_URL}/api/track/${encodeURIComponent(refInput.trim())}`);
      const data = await res.json();
      setTrackResult(data);
    } catch (err) {
      setTrackResult({ found: false, message: "Unable to reach server." });
    } finally {
      setTracking(false);
    }
  };

  const rate = FEE_RATES[selectedSvc] || FEE_RATES.birth_certificate;
  const unitFee = isUrgent ? rate.urgent : rate.base;
  const totalFee = selectedSvc === "passport_application" || selectedSvc === "driving_licence"
    ? unitFee
    : unitFee * copies;

  return (
    <div style={{ maxWidth: "1200px", margin: "1.5rem auto", padding: "0 1rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1.25rem" }}>
      {/* Application Status Tracker */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Search size={18} color="var(--primary)" />
            <span>{t(language, "trackerTitle")}</span>
          </span>
        </div>
        <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
          {t(language, "trackerDesc")}
        </p>

        <form onSubmit={handleTrack} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
          <input
            type="text"
            className="form-input"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder={t(language, "trackerPlaceholder")}
          />
          <button
            type="submit"
            disabled={tracking}
            style={{
              background: "var(--primary)",
              color: "white",
              border: "none",
              borderRadius: "8px",
              padding: "0 1.1rem",
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap"
            }}
          >
            {tracking ? "..." : t(language, "trackerCheckBtn")}
          </button>
        </form>

        {trackResult && (
          <div
            style={{
              padding: "1rem",
              borderRadius: "8px",
              background: trackResult.found ? "#f0fdf4" : "#fef2f2",
              border: `1px solid ${trackResult.found ? "#bbf7d0" : "#fecaca"}`,
              fontSize: "0.85rem"
            }}
          >
            {trackResult.found ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 700, color: "#166534" }}>
                  {trackResult.submitted ? <CheckCircle2 size={16} /> : <Clock size={16} />}
                  <span>Status: {trackResult.status}</span>
                </div>
                <div><strong>Reference:</strong> {trackResult.reference_id}</div>
                <div><strong>Service:</strong> {trackResult.service_title?.[language] || trackResult.service_title?.en || trackResult.service_id}</div>
                <div><strong>Progress:</strong> {trackResult.filled_fields} / {trackResult.total_fields} fields completed</div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#991b1b" }}>
                <AlertCircle size={16} />
                <span>{trackResult.message || "Reference not found."}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Statutory Fee Calculator */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Calculator size={18} color="var(--secondary)" />
            <span>{t(language, "feeCalcTitle")}</span>
          </span>
        </div>
        <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
          {t(language, "feeCalcDesc")}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div>
            <label className="form-label">{t(language, "navPortal")}</label>
            <select
              className="form-input"
              value={selectedSvc}
              onChange={(e) => setSelectedSvc(e.target.value)}
            >
              {Object.entries(FEE_RATES).map(([id, info]) => (
                <option key={id} value={id}>
                  {t(language, `service_${id}`) || info.label}
                </option>
              ))}
            </select>
          </div>

          {(selectedSvc === "birth_certificate" || selectedSvc === "marriage_certificate" || selectedSvc === "grama_niladhari_certificate") && (
            <div>
              <label className="form-label">{t(language, "copiesCount")}</label>
              <input
                type="number"
                min={1}
                max={10}
                className="form-input"
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              />
            </div>
          )}

          {(selectedSvc === "passport_application" || selectedSvc === "driving_licence") && (
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.88rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
              />
              <span>{t(language, "urgentService")}</span>
            </label>
          )}

          <div
            style={{
              marginTop: "0.4rem",
              padding: "1rem",
              background: "#f8fafc",
              border: "1px solid var(--border)",
              borderRadius: "10px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 600, color: "var(--primary)" }}>
              <FileCheck2 size={18} />
              <span>{t(language, "estimatedFee")}</span>
            </div>
            <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--secondary)" }}>
              LKR {totalFee.toLocaleString()}.00
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
