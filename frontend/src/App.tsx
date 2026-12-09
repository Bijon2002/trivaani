import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Activity, ArrowRight, ArrowLeft } from "lucide-react";
import { useSession } from "./hooks/useSession";
import { Header } from "./components/Header";
import { ConsentModal } from "./components/ConsentModal";
import { FormPanel } from "./components/FormPanel";
import { VoicePanel } from "./components/VoicePanel";
import { DocumentScanner } from "./components/DocumentScanner";
import { ActionLog } from "./components/ActionLog";
import { ConfirmModal } from "./components/ConfirmModal";
import { SriLankaSplash } from "./components/SriLankaSplash";
import { ServicePortal } from "./components/ServicePortal";
import { StatusTracker } from "./components/StatusTracker";
import { AboutUs } from "./components/AboutUs";
import { GuidedTour } from "./components/GuidedTour";
import { t } from "./i18n";

const TOUR_DESTINATIONS: Array<{
  view: "portal" | "workspace" | "tracker";
  step?: 1 | 2;
}> = [
  { view: "portal" },
  { view: "portal" },
  { view: "portal" },
  { view: "workspace", step: 1 },
  { view: "workspace", step: 2 },
  { view: "tracker" }
];

const TOUR_DISMISSED_KEY = "trivaani:guided-tour-dismissed";

const hasDismissedTour = () => {
  try {
    return window.sessionStorage.getItem(TOUR_DISMISSED_KEY) === "true";
  } catch (error) {
    console.warn("Unable to read the guided-tour preference.", error);
    return false;
  }
};

const rememberTourDismissal = () => {
  try {
    window.sessionStorage.setItem(TOUR_DISMISSED_KEY, "true");
  } catch (error) {
    console.warn("Unable to save the guided-tour preference.", error);
  }
};

export const App: React.FC = () => {
  const {
    sessionId,
    serviceId,
    language,
    serviceConfig,
    availableServices,
    sessionData,
    conversation,
    actionLogs,
    isRecording,
    isConnected,
    agentState,
    agentMessage,
    activeFieldId,
    showConfirmModal,
    showConsentModal,
    simpleMode,
    submitState,
    submitError,
    trackingToken,
    setShowConfirmModal,
    setSimpleMode,
    acceptConsent,
    toggleRecording,
    sendTextMessage,
    switchLanguage,
    switchService,
    updateFieldManual,
    userConfirm,
    submitApplication,
    uploadDocument
  } = useSession();

  const [activeView, setActiveView] = useState<"portal" | "workspace" | "tracker" | "about">("portal");
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | "log">(1);
  const [fontScale, setFontScale] = useState<number>(1);
  const [tourMode, setTourMode] = useState<"welcome" | "tour" | null>(null);
  const [tourStep, setTourStep] = useState(0);
  const [tourDismissed, setTourDismissed] = useState(hasDismissedTour);

  const filledCount = sessionData?.missing?.filled_fields_count || 0;
  const totalReq = sessionData?.missing?.total_required_fields || 1;
  const hasDocs = (sessionData?.uploaded_documents?.length || 0) > 0;
  const isConfirmed = Boolean(sessionData?.confirmed);
  const isSubmitted = Boolean(sessionData?.submitted);

  useEffect(() => {
    if (isSubmitted) {
      setActiveStep(4);
    }
  }, [isSubmitted]);

  useEffect(() => {
    document.documentElement.lang = language === "si" ? "si" : language === "ta" ? "ta" : "en";
  }, [language]);

  useEffect(() => {
    if (!showConsentModal && activeView === "portal" && !tourDismissed && !tourMode) {
      setTourMode("welcome");
    }
  }, [activeView, showConsentModal, tourDismissed, tourMode]);

  useEffect(() => {
    document.documentElement.style.fontSize = `${16 * fontScale}px`;
    return () => {
      document.documentElement.style.fontSize = "";
    };
  }, [fontScale]);

  const startTour = () => {
    setActiveView("portal");
    setTourStep(0);
    setTourMode("tour");
  };

  const dismissTour = () => {
    rememberTourDismissal();
    setTourDismissed(true);
    setTourMode(null);
  };

  const changeTourStep = (step: number) => {
    if (step >= TOUR_DESTINATIONS.length) {
      dismissTour();
      return;
    }
    setTourStep(step);
    const destination = TOUR_DESTINATIONS[step];
    setActiveView(destination.view);
    if (destination.step) setActiveStep(destination.step);
  };

  return (
    <div className={simpleMode ? "simple-mode" : ""}>
      <SriLankaSplash />
      <Header
        language={language}
        onLanguageChange={switchLanguage}
        serviceId={serviceId}
        onServiceChange={switchService}
        availableServices={availableServices}
        simpleMode={simpleMode}
        onToggleSimpleMode={() => setSimpleMode(!simpleMode)}
        isConnected={isConnected}
        agentState={agentState}
        agentMessage={agentMessage}
        fontScale={fontScale}
        onFontScaleChange={setFontScale}
        activeView={activeView}
        onViewChange={setActiveView}
        onStartTour={startTour}
      />

      {activeView === "portal" && (
        <div key="view-portal" className="page-transition">
          <ServicePortal
            language={language}
            services={availableServices}
            onSelectService={(id) => {
              switchService(id);
              setActiveStep(1);
              setActiveView("workspace");
            }}
          />
        </div>
      )}

      {activeView === "tracker" && (
        <div key="view-tracker" className="page-transition">
          <StatusTracker
            language={language}
            currentSubmissionId={sessionData?.submission_id}
            trackingToken={trackingToken}
          />
        </div>
      )}

      {activeView === "about" && (
        <div key="view-about" className="page-transition">
          <AboutUs
            language={language}
            onBackHome={() => setActiveView("portal")}
          />
        </div>
      )}

      {activeView === "workspace" && (
      <div key="view-workspace" className="page-transition">
      {/* Official Gov Breadcrumb Bar */}
      <div className="gov-breadcrumb">
        <div className="gov-breadcrumb-inner">
          <button type="button" onClick={() => setActiveView("portal")}>{t(language, "navPortal")}</button>
          <span>/</span>
          <span>{serviceConfig?.department?.[language] || serviceConfig?.department?.en || "e-Services"}</span>
          <span>/</span>
          <strong>{serviceConfig?.title?.[language] || serviceConfig?.title?.en || serviceId}</strong>
        </div>
      </div>

      {/* Official Sri Lanka e-Services Hero Banner (gov.lk / rgd.gov.lk style) */}
      {serviceConfig && (
        <section className="gov-hero-banner">
          <div className="gov-hero-inner">
            <div>
              <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.8px", color: "#FFBE29", fontWeight: 700, marginBottom: "0.25rem" }}>
                {serviceConfig.department?.[language] || serviceConfig.department?.en}
              </div>
              <h1 style={{ fontSize: "1.35rem", fontWeight: 700, margin: 0 }}>
                {serviceConfig.title?.[language] || serviceConfig.title?.en}
              </h1>
              <p style={{ fontSize: "0.82rem", color: "#e2e8f0", marginTop: "0.25rem", maxWidth: "680px" }}>
                {serviceConfig.description?.[language] || serviceConfig.description?.en}
              </p>
            </div>
            <img
              src="/citizen_portal_hero.jpg"
              alt="Citizen Digital Portal"
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "12px",
                objectFit: "cover",
                border: "2px solid rgba(255, 190, 41, 0.7)",
                boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                flexShrink: 0
              }}
            />
          </div>
        </section>
      )}

      {/* Interactive 4-Step Citizen Journey Progress Bar + Action Log Tab */}
      <div className="journey-stepper" style={{ gridTemplateColumns: "repeat(4, 1fr) auto" }}>
        <button
          type="button"
          onClick={() => setActiveStep(1)}
          className={`journey-step ${activeStep === 1 ? "active" : filledCount >= totalReq ? "done" : ""}`}
        >
          {filledCount >= totalReq ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step1")} ({filledCount}/{totalReq})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveStep(2)}
          className={`journey-step ${activeStep === 2 ? "active" : hasDocs ? "done" : ""}`}
        >
          {hasDocs ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step2")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveStep(3);
            setShowConfirmModal(true);
          }}
          className={`journey-step ${activeStep === 3 ? "active" : isConfirmed ? "done" : ""}`}
        >
          {isConfirmed ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step3")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveStep(4);
            setShowConfirmModal(true);
          }}
          className={`journey-step ${activeStep === 4 ? "active" : isSubmitted ? "done" : ""}`}
        >
          {isSubmitted ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step4")}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveStep(activeStep === "log" ? 1 : "log")}
          className={`journey-step ${activeStep === "log" ? "active" : ""}`}
          title={t(language, "actionLogTitle")}
        >
          <Activity size={16} />
          <span>{t(language, "actionLogTitle")} ({actionLogs.length})</span>
        </button>
      </div>

      <main className="main-container">
        {/* Left column: Spacious Voice Assistant */}
        <VoicePanel
          conversation={conversation}
          isRecording={isRecording}
          onToggleRecording={toggleRecording}
          onSendText={sendTextMessage}
          language={language}
          agentState={agentState}
          agentMessage={agentMessage}
        />

        {/* Right column: Spacious Active Step Workspace */}
        <div key={`step-${activeStep}`} className="page-transition" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          {activeStep === 1 && (
            <>
              <FormPanel
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                activeFieldId={activeFieldId}
                onFieldChange={updateFieldManual}
                onRequestSubmit={() => setShowConfirmModal(true)}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  style={{
                    background: "var(--primary)",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.5rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <span>{t(language, "nextToDocs")}</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </>
          )}

          {activeStep === 2 && (
            <>
              <DocumentScanner
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                onUploadDocument={uploadDocument}
              />
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  style={{
                    background: "#e2e8f0",
                    color: "#1e293b",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.25rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>{t(language, "backToForm")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(3);
                    setShowConfirmModal(true);
                  }}
                  style={{
                    background: "var(--success)",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.5rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <span>{t(language, "nextToReview")}</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </>
          )}

          {(activeStep === 3 || activeStep === 4) && (
            <>
              <FormPanel
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                activeFieldId={activeFieldId}
                onFieldChange={updateFieldManual}
                onRequestSubmit={() => setShowConfirmModal(true)}
              />
              <div style={{ display: "flex", justifyContent: "flex-start" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  style={{
                    background: "#e2e8f0",
                    color: "#1e293b",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.25rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>{t(language, "backToDocs")}</span>
                </button>
              </div>
            </>
          )}

          {activeStep === "log" && (
            <ActionLog logs={actionLogs} sessionId={sessionId} language={language} />
          )}
        </div>
      </main>
      </div>
      )}

      <footer className="gov-footer-full">
        <div className="gov-footer-grid">
          <div>
            <h4>{t(language, "footerCol1Title")}</h4>
            <p style={{ fontWeight: 700, color: "#FFBE29", marginBottom: "0.35rem" }}>{t(language, "footerHours")}</p>
            <p>{t(language, "footerText")}</p>
          </div>
          <div>
            <h4>{t(language, "footerCol2Title")}</h4>
            <ul>
              {availableServices.map((service) => (
                <li key={service.service_id}>
                  <button
                    type="button"
                    onClick={() => {
                      switchService(service.service_id);
                      setActiveStep(1);
                      setActiveView("workspace");
                    }}
                  >
                    {service.title?.[language] || service.title?.en || service.service_id}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>{t(language, "footerCol3Title")}</h4>
            <ul>
              <li><a href="https://www.gov.lk" target="_blank" rel="noreferrer">gov.lk - Official Portal</a></li>
              <li><a href="https://eservices.gov.lk" target="_blank" rel="noreferrer">eservices.gov.lk</a></li>
              <li><a href="https://www.gic.gov.lk" target="_blank" rel="noreferrer">1919 - Gov Information Centre</a></li>
              <li><a href="https://www.immigration.gov.lk" target="_blank" rel="noreferrer">Dept. of Immigration</a></li>
            </ul>
          </div>
        </div>
        <div className="gov-footer-bottom">
          <span>Trivaani · Built by Team CodeMode (Lead: Bijosilin Marisilin) · SLIIT Northern Uni, Jaffna</span>
          <span>DevFest Sri Lanka 2026 · GDG Sri Lanka</span>
        </div>
      </footer>

      <ConsentModal
        isOpen={showConsentModal}
        onAccept={() => {
          void acceptConsent();
        }}
        language={language}
      />

      <ConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        sessionData={sessionData}
        serviceConfig={serviceConfig}
        language={language}
        onConfirm={() => {
          void userConfirm();
        }}
        onSubmit={() => {
          void submitApplication();
        }}
        submitState={submitState}
        submitError={submitError}
      />

      <GuidedTour
        mode={tourMode}
        step={tourStep}
        language={language}
        onStart={startTour}
        onSkip={dismissTour}
        onStepChange={changeTourStep}
      />
    </div>
  );
};

export default App;
