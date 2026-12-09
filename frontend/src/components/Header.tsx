import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Compass, ShieldCheck } from "lucide-react";
import { AgentState } from "../hooks/useSession";
import { t } from "../i18n";

interface HeaderProps {
  language: string;
  onLanguageChange: (lang: string) => void;
  serviceId: string;
  onServiceChange: (serviceId: string) => void;
  availableServices: Array<{
    service_id: string;
    title: Record<string, string>;
    description?: Record<string, string>;
    is_illustrative?: boolean;
  }>;
  simpleMode: boolean;
  onToggleSimpleMode: () => void;
  isConnected: boolean;
  agentState: AgentState;
  agentMessage?: string;
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
  activeView: "portal" | "workspace" | "tracker" | "about";
  onViewChange: (view: "portal" | "workspace" | "tracker" | "about") => void;
  onStartTour: () => void;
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
  onViewChange,
  onStartTour
}) => {
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  const servicePickerRef = useRef<HTMLDivElement>(null);
  const servicePickerTriggerRef = useRef<HTMLButtonElement>(null);
  const serviceOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedService = availableServices.find((service) => service.service_id === serviceId);

  const serviceTitle = (service: typeof availableServices[number]) => {
    const title = service.title?.[language] || service.title?.en || service.service_id;
    return service.is_illustrative ? title.replace(/\s*\([^)]*\)\s*$/, "") : title;
  };
  const serviceBadgeLabel = (service: typeof availableServices[number]) =>
    t(language, service.is_illustrative ? "illustrativeBadge" : "demoBadge");
  const selectedServiceLabel = selectedService
    ? `${serviceTitle(selectedService)}, ${serviceBadgeLabel(selectedService)}`
    : serviceId;

  const focusServiceOption = (index: number) => {
    const optionCount = availableServices.length;
    if (optionCount === 0) return;
    const nextIndex = ((index % optionCount) + optionCount) % optionCount;
    serviceOptionRefs.current[nextIndex]?.focus();
  };

  useEffect(() => {
    if (!servicePickerOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !servicePickerRef.current?.contains(event.target)) {
        setServicePickerOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setServicePickerOpen(false);
        servicePickerTriggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [servicePickerOpen]);

  const chooseService = (nextServiceId: string) => {
    onServiceChange(nextServiceId);
    onViewChange("workspace");
    setServicePickerOpen(false);
    servicePickerTriggerRef.current?.focus();
  };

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
          <button type="button" className="tour-launcher" onClick={onStartTour}>
            <Compass size={15} aria-hidden="true" />
            <span>{t(language, "guidedTourLabel")}</span>
          </button>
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

        <div className="header-controls" data-tour-target="header-controls">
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
        <div className="gov-navbar-inner" data-tour-target="primary-navigation">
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

          <div
            className="service-picker"
            ref={servicePickerRef}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
                setServicePickerOpen(false);
              }
            }}
          >
            <button
              type="button"
              className={`service-picker-trigger ${servicePickerOpen ? "open" : ""}`}
              ref={servicePickerTriggerRef}
              aria-expanded={servicePickerOpen}
              aria-controls="service-picker-options"
              aria-label={`${t(language, "selectService")}: ${selectedServiceLabel}`}
              onClick={() => setServicePickerOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && !servicePickerOpen) {
                  event.preventDefault();
                  setServicePickerOpen(true);
                  const selectedIndex = availableServices.findIndex((service) => service.service_id === serviceId);
                  window.requestAnimationFrame(() => focusServiceOption(Math.max(0, selectedIndex)));
                }
              }}
            >
              <span className="service-picker-copy">
                <span className="service-picker-label">{t(language, "selectService")}</span>
                <span className="service-picker-current">
                  <span>{selectedService ? serviceTitle(selectedService) : serviceId}</span>
                  {selectedService && (
                    <span className={`service-picker-badge ${selectedService.is_illustrative ? "service-picker-badge--illustrative" : "service-picker-badge--demo"}`}>
                      {serviceBadgeLabel(selectedService)}
                    </span>
                  )}
                </span>
              </span>
              <ChevronDown
                size={18}
                aria-hidden="true"
                className={`service-picker-chevron ${servicePickerOpen ? "open" : ""}`}
              />
            </button>
            <div
              id="service-picker-options"
              className="service-picker-menu"
              role="group"
              aria-label={t(language, "selectService")}
              hidden={!servicePickerOpen}
            >
              <div className="service-picker-heading">{t(language, "selectService")}</div>
              {availableServices.map((service, index) => {
                const description = service.description?.[language] || service.description?.en;
                return (
                  <button
                    type="button"
                    key={service.service_id}
                    ref={(element) => {
                      serviceOptionRefs.current[index] = element;
                    }}
                    className={`service-picker-option ${service.service_id === serviceId ? "selected" : ""}`}
                    aria-current={service.service_id === serviceId ? "true" : undefined}
                    onClick={() => chooseService(service.service_id)}
                    onKeyDown={(event) => {
                      const currentIndex = availableServices.findIndex((item) => item.service_id === service.service_id);
                      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                        event.preventDefault();
                        focusServiceOption(currentIndex + (event.key === "ArrowDown" ? 1 : -1));
                      } else if (event.key === "Home" || event.key === "End") {
                        event.preventDefault();
                        focusServiceOption(event.key === "Home" ? 0 : availableServices.length - 1);
                      }
                    }}
                  >
                    <span className="service-picker-option-copy">
                      <span className="service-picker-option-title">{serviceTitle(service)}</span>
                      {description && <span className="service-picker-option-description">{description}</span>}
                    </span>
                    <span className="service-picker-option-meta">
                      <span className={`service-picker-badge ${service.is_illustrative ? "service-picker-badge--illustrative" : "service-picker-badge--demo"}`}>
                        {serviceBadgeLabel(service)}
                      </span>
                      {service.service_id === serviceId && <Check size={18} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </nav>
    </>
  );
};
