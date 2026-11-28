import React from "react";
import { ShieldCheck, PhoneCall } from "lucide-react";
import { t } from "../i18n";

interface HeaderProps {
  language: string;
  onLanguageChange: (lang: string) => void;
  serviceId: string;
  onServiceChange: (serviceId: string) => void;
  availableServices: Array<{ service_id: string; title: any; is_illustrative?: boolean }>;
  simpleMode: boolean;
  onToggleSimpleMode: () => void;
  isConnected: boolean;
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
}

export const Header: React.FC<HeaderProps> = ({
  language,
  onLanguageChange,
  serviceId,
  onServiceChange,
  availableServices,
  simpleMode,
  onToggleSimpleMode,
  isConnected,
  fontScale,
  onFontScaleChange
}) => {
  return (
    <>
      {/* Official Sri Lankan Government Top Strip with Accessibility Toolbar (rgd.gov.lk style) */}
      <div className="gov-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <div className="gov-flag-strip" aria-hidden="true">
            <span style={{ width: "8px", background: "#00534E" }} />
            <span style={{ width: "8px", background: "#EB7400" }} />
            <span style={{ width: "16px", background: "#FFBE29" }} />
          </div>
          <span>{t(language, "govTopBar")}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
            <button type="button" className="gov-a11y-btn" onClick={() => onFontScaleChange(Math.max(0.9, fontScale - 0.1))} title="Decrease text size">A-</button>
            <button type="button" className="gov-a11y-btn" onClick={() => onFontScaleChange(1)} title="Reset text size">A</button>
            <button type="button" className="gov-a11y-btn" onClick={() => onFontScaleChange(Math.min(1.25, fontScale + 0.1))} title="Increase text size">A+</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", opacity: 0.95 }}>
            <PhoneCall size={13} />
            <span>1919</span>
          </div>
        </div>
      </div>

      {/* Institutional Navy Header */}
      <header className="app-header">
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div className="brand-title">
            {/* Sri Lanka Gov Emblem Style Crest */}
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "50%",
                background: "rgba(255, 190, 41, 0.15)",
                border: "2px solid #FFBE29",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <ShieldCheck size={22} color="#FFBE29" />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <span>Trivaani</span>
                <span className="brand-badge">gov.lk Prototype</span>
              </div>
              <div style={{ fontSize: "0.72rem", fontWeight: 400, color: "#cbd5e1", marginTop: "1px" }}>
                {t(language, "brandSub")}
              </div>
            </div>
          </div>

          <select
            value={serviceId}
            onChange={(e) => onServiceChange(e.target.value)}
            style={{
              background: "rgba(255, 255, 255, 0.12)",
              color: "white",
              border: "1px solid rgba(255, 255, 255, 0.3)",
              padding: "0.4rem 0.75rem",
              borderRadius: "6px",
              fontSize: "0.85rem",
              cursor: "pointer"
            }}
          >
            {availableServices.map((svc) => (
              <option key={svc.service_id} value={svc.service_id} style={{ color: "black" }}>
                {svc.is_illustrative ? "[Illustrative] " : ""}
                {svc.title?.[language] || svc.title?.en || svc.service_id}
              </option>
            ))}
          </select>
        </div>

        <div className="header-controls">
          <div style={{ display: "flex", gap: "0.3rem" }}>
            <button
              className={`btn-lang ${language === "en" ? "active" : ""}`}
              onClick={() => onLanguageChange("en")}
            >
              English
            </button>
            <button
              className={`btn-lang ${language === "si" ? "active" : ""}`}
              onClick={() => onLanguageChange("si")}
            >
              සිංහල
            </button>
            <button
              className={`btn-lang ${language === "ta" ? "active" : ""}`}
              onClick={() => onLanguageChange("ta")}
            >
              தமிழ்
            </button>
          </div>

          <button
            className="btn-mode"
            onClick={onToggleSimpleMode}
            style={{
              background: simpleMode ? "#FFBE29" : "rgba(255, 255, 255, 0.2)",
              color: simpleMode ? "#002244" : "white",
              fontWeight: simpleMode ? "bold" : "normal"
            }}
          >
            {simpleMode ? t(language, "standardMode") : t(language, "simpleMode")}
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem" }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: isConnected ? "#10b981" : "#f59e0b"
              }}
            />
            <span>{isConnected ? t(language, "liveVoice") : t(language, "ready")}</span>
          </div>
        </div>
      </header>
    </>
  );
};
