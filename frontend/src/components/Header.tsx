import React from "react";
import { ShieldCheck } from "lucide-react";
import { AgentState } from "../hooks/useSession";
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
  agentState: AgentState;
  agentMessage?: string;
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
  activeView: "portal" | "workspace" | "tracker" | "about";
  onViewChange: (view: "portal" | "workspace" | "tracker" | "about") => void;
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
  agentState,
  agentMessage,
  fontScale,
  onFontScaleChange,
  activeView,
  onViewChange
}) => {
  const statusLabel =
    agentState === "live"
      ? t(language, "liveVoice")
      : agentState === "connecting"
        ? t(language, "agentConnecting")
        : agentState === "simulated"
          ? t(language, "agentSimulated")
          : agentState === "degraded"
            ? t(language, "agentDegraded")
            : agentState === "unavailable"
              ? t(language, "agentUnavailable")
              : t(language, "ready");
  const statusColor =
    agentState === "live"
      ? "#10b981"
      : agentState === "connecting"
        ? "#38bdf8"
        : agentState === "simulated"
          ? "#f59e0b"
          : agentState === "degraded"
            ? "#f97316"
            : agentState === "unavailable"
              ? "#ef4444"
              : isConnected
                ? "#10b981"
                : "#f59e0b";

  return (
    <>
      {/* Government-style top strip with prototype disclaimer and accessibility toolbar */}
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
        </div>
      </div>

      {/* Institutional Navy Header */}
      <header className="app-header">
        <button
          type="button"
          className="brand-home-btn"
          onClick={() => onViewChange("portal")}
          title={t(language, "navPortal")}
        >
          <div className="brand-title">
            <div className="brand-crest">
              <ShieldCheck size={22} color="#FFBE29" />
            </div>
            <div style={{ textAlign: "left" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "nowrap" }}>
                <span>Trivaani</span>
                <span className="brand-badge">Independent Prototype</span>
              </div>
              <div className="brand-subtext">
                {t(language, "brandSub")}
              </div>
            </div>
          </div>
        </button>

        <div className="header-controls">
          <div className="lang-group">
            <button
              type="button"
              className={`btn-lang ${language === "en" ? "active" : ""}`}
              onClick={() => onLanguageChange("en")}
            >
              English
            </button>
            <button
              type="button"
              className={`btn-lang ${language === "si" ? "active" : ""}`}
              onClick={() => onLanguageChange("si")}
            >
              සිංහල
            </button>
            <button
              type="button"
              className={`btn-lang ${language === "ta" ? "active" : ""}`}
              onClick={() => onLanguageChange("ta")}
            >
              தமிழ்
            </button>
          </div>

          <button
            type="button"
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

          <div className="live-status-pill" title={agentMessage || statusLabel}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: statusColor
              }}
            />
            <span>{statusLabel}</span>
          </div>
        </div>
      </header>

      {/* Secondary Portal Navigation & Service Selector Bar (eservices.gov.lk style) */}
      <nav className="gov-navbar" aria-label="Primary portal navigation">
        <div className="gov-navbar-inner">
          <div className="gov-subnav">
            <button
              type="button"
              className={`gov-nav-tab ${activeView === "portal" ? "active" : ""}`}
              onClick={() => onViewChange("portal")}
            >
              {t(language, "navPortal")}
            </button>
            <button
              type="button"
              className={`gov-nav-tab ${activeView === "workspace" ? "active" : ""}`}
              onClick={() => onViewChange("workspace")}
            >
              {t(language, "navWorkspace")}
            </button>
            <button
              type="button"
              className={`gov-nav-tab ${activeView === "tracker" ? "active" : ""}`}
              onClick={() => onViewChange("tracker")}
            >
              {t(language, "navTracker")}
            </button>
            <button
              type="button"
              className={`gov-nav-tab ${activeView === "about" ? "active" : ""}`}
              onClick={() => onViewChange("about")}
            >
              {t(language, "navAbout")}
            </button>
          </div>

          <select
            className="gov-service-select"
            value={serviceId}
            onChange={(e) => {
              onServiceChange(e.target.value);
              onViewChange("workspace");
            }}
            aria-label="Select demo service"
          >
            {availableServices.map((svc) => (
              <option key={svc.service_id} value={svc.service_id} style={{ color: "black" }}>
                {svc.is_illustrative ? "[Illustrative] " : ""}
                {svc.title?.[language] || svc.title?.en || svc.service_id}
              </option>
            ))}
          </select>
        </div>
      </nav>
    </>
  );
};
